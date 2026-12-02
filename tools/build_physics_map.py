"""Generate the public map from the editable catalog, with no build dependencies."""

import argparse
from collections import defaultdict
from html import escape
import json
from pathlib import Path
import re

ROOT = Path(__file__).resolve().parents[1]
KINDS = {"先修": "prerequisite", "共用方法": "method", "应用": "application"}
COLORS = {"jade", "teal", "blue", "amber", "violet", "rose"}
PATHS = (
    ("从运动到量子控制", ("newtonian-mechanics", "oscillations", "quantum-optics")),
    ("从数学到天文观测", ("mathematical-methods", "signals", "radiation-processes", "astrophysics")),
    ("从量子态到芯片", ("quantum-mechanics", "solid-state-physics", "semiconductor-physics", "semiconductor-devices", "integrated-circuits")),
    ("从热学到临界现象", ("thermal-physics", "statistical-mechanics", "phase-transitions", "conformal-field-theory")),
)


def rows(name, size):
    for number, line in enumerate((ROOT / "data" / name).read_text(encoding="utf-8").splitlines(), 1):
        if not line or line.startswith("#"):
            continue
        fields = [field.strip() for field in line.split("|")]
        if len(fields) != size:
            raise ValueError(f"{name}:{number}: expected {size} fields")
        yield fields


def read_catalog():
    groups, topics, links, adjacency = {}, {}, {}, defaultdict(list)
    group = None
    for node, title, label, description in rows("physics-topics.txt", 4):
        name = node.removeprefix("@")
        if not re.fullmatch(r"[a-z0-9-]+", name) or not title or not label:
            raise ValueError(f"Invalid catalog entry: {node}")
        if node.startswith("@"):
            if name in groups or label not in COLORS or not description:
                raise ValueError(f"Invalid group: {node}")
            group = name
            groups[name] = {"id": name, "title": title, "color": label, "summary": description, "nodes": []}
            continue
        if node in topics or group is None:
            raise ValueError(f"Duplicate or ungrouped node: {node}")
        href = f"/Equimophysics/{node}.html" if description == "=" else description
        if href and (href.startswith("//") or not re.fullmatch(r"[/a-zA-Z0-9.#_-]+", href)):
            raise ValueError(f"Invalid reading link: {href}")
        topics[node] = {"id": node, "title": title, "terms": label, "href": href, "group": group}
        groups[group]["nodes"].append(node)
    for source, target, kind, note in rows("physics-relations.txt", 4):
        if source not in topics or target not in topics or source == target or kind not in KINDS or not note:
            raise ValueError(f"Invalid relation: {source} → {target}")
        if (source, target) in links:
            raise ValueError(f"Duplicate relation: {source} → {target}")
        link = {"source": source, "target": target, "kind": KINDS[kind], "label": kind, "note": note}
        links[source, target] = link
        adjacency[source].append(link)
        adjacency[target].append(link)
    isolated = set(topics) - set(adjacency)
    if isolated:
        raise ValueError(f"Topics with no connections: {sorted(isolated)}")
    return groups, topics, links, adjacency


def topic_link(topic, attributes=""):
    return f'<a href="#topic-{topic["id"]}"{attributes}>{escape(topic["title"])}</a>'


def relation(link, topics, node):
    outgoing = link["source"] == node
    peer = topics[link["target"] if outgoing else link["source"]]
    arrow = '→' if outgoing else '←'
    return (
        '<li><div class="map-relation-title">'
        f'<span class="map-kind {link["kind"]}">{link["label"]}</span> '
        f'<span aria-hidden="true">{arrow}</span><span class="map-sr">{"指向" if outgoing else "来自"}</span> '
        f'{topic_link(peer)}</div><p>{escape(link["note"])}</p></li>'
    )


def topic_card(topic, topics, adjacent):
    node, title = topic["id"], escape(topic["title"])
    href = escape(topic["href"], quote=True)
    read = f'<a class="map-read" href="{href}">关联阅读 ↗</a>' if href else '<span class="map-scope">导图概览</span>'
    return f'''<article class="map-topic" id="topic-{node}" data-topic="{node}">
  <h3>{title}</h3>
  <p class="map-terms">{escape(topic["terms"])}</p>
  <div class="map-topic-links">{read}<button type="button" class="map-link map-js" data-select="{node}">查看关系图<span class="map-sr">：{title}</span></button></div>
  <details><summary>关系列表 · {len(adjacent)}</summary><ul class="map-inline-relations">{''.join(relation(link, topics, node) for link in adjacent)}</ul></details>
</article>'''


def render_paths(topics, links):
    cards = []
    for title, route in PATHS:
        steps = []
        for i, name in enumerate(route):
            if i:
                link = links[route[i - 1], name]
                steps.append(f'<span class="map-path-edge {link["kind"]}">{link["label"]}<b aria-hidden="true">→</b></span>')
            steps.append(topic_link(topics[name], ' class="map-path-node"'))
        cards.append(f'<article class="map-path"><h3>{title}</h3><div class="map-path-steps">{"".join(steps)}</div></article>')
    return '\n'.join(cards)


def render():
    groups, topics, links, adjacent = read_catalog()
    sections = []
    for group in groups.values():
        nodes = group["nodes"]
        cards = '\n'.join(topic_card(topics[node], topics, adjacent[node]) for node in nodes)
        sections.append(f'''<section class="map-group {group["color"]}" id="group-{group["id"]}" data-group="{group["id"]}" aria-labelledby="heading-{group["id"]}">
  <div class="map-group-heading"><h2 id="heading-{group["id"]}">{escape(group["title"])}</h2><span>{len(nodes)} 个主题</span></div>
  <p>{escape(group["summary"])}</p>
  <div class="map-topics">\n{cards}\n</div>
</section>''')
    group_links = '\n'.join(f'<a class="{g["color"]}" href="#group-{g["id"]}">{escape(g["title"])}</a>' for g in groups.values())
    options = '\n'.join(f'<option value="{g["id"]}">{escape(g["title"])}</option>' for g in groups.values())
    catalog = json.dumps({"topics": topics, "links": list(links.values())}, ensure_ascii=False, separators=(",", ":")).replace("<", "\\u003c")
    return f'''<!doctype html>
<!-- Generated by tools/build_physics_map.py. Edit the catalog in data/ and regenerate. -->
<html lang="zh-CN">
<head>
  <meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
  <meta name="description" content="物理学综合思维导图，按学科分块浏览主题与先修、方法和应用联系。">
  <title>物理学综合思维导图 · 一生的物理</title>
  <link rel="stylesheet" href="assets/site.css"><link rel="stylesheet" href="assets/physics-map.css">
  <script src="assets/physics-map.js" defer></script>
</head>
<body>
<a class="skip" href="#main">跳到正文</a>
<header><div class="wrap"><a class="brand" href="./"><b>E</b><span>一生的物理<small>OBSERVE · THINK · RETURN</small></span></a>
<nav class="nav" aria-label="主导航"><a href="./">首页</a><a href="learn.html">开始学习</a><a href="physics-map.html" aria-current="page">物理导图</a><a href="resources.html">知识与子站</a><a href="journal.html">我的问题簿</a></nav></div></header>
<main class="map-main" id="main">
  <section class="map-hero"><div class="wrap">
    <div class="map-hero-copy"><h1>物理学综合思维导图</h1><p>从数学和实验方法出发，沿矩形分区走向力学、量子、引力和交叉应用。点击一个主题，查看它用到了什么，又能解释什么。</p><div class="actions"><a class="button" href="#map-index">浏览学科分区</a><a class="button secondary" href="#map-paths">看几条学习路径</a></div></div>
    <dl class="map-stats"><div><dt>学科分区</dt><dd>{len(groups)}</dd></div><div><dt>主题节点</dt><dd>{len(topics)}</dd></div><div><dt>具体联系</dt><dd>{len(links)}</dd></div></dl>
  </div></section>
  <div class="wrap">
    <section class="map-section" id="map-paths" aria-labelledby="paths-title"><h2 id="paths-title">沿一条线先走一遍</h2>
      <ul class="map-legend" aria-label="关系图例"><li><span class="map-kind prerequisite">先修</span> 建议先掌握的概念</li><li><span class="map-kind method">共用方法</span> 两个主题共用的工具或结构</li><li><span class="map-kind application">应用</span> 概念用到的另一个问题</li></ul>
      <div class="map-paths">{render_paths(topics, links)}</div>
      <p class="hint">箭头表示本图选定的联系方向，可沿箭头或逆向查找。学习路径列出关键连接，完整先修请查对应课程。</p>
    </section>
    <section class="map-section map-inspector map-js" id="map-inspector" aria-labelledby="map-selected-title">
      <div class="map-inspector-head"><div><p class="eyebrow">主题关系</p><h2 id="map-selected-title" tabindex="-1">量子力学</h2></div><div><label for="map-relation-filter">关系类型</label><select id="map-relation-filter"><option value="all">全部关系</option><option value="prerequisite">先修</option><option value="method">共用方法</option><option value="application">应用</option></select></div></div>
      <p class="hint">点关系中的矩形，可切换到相连的主题。箭头与标签说明关系的方向和类型。</p>
      <div class="map-network" id="map-network"></div><p class="map-sr" id="map-relation-status" role="status"></p>
    </section>
    <section class="map-section" id="map-index" aria-labelledby="map-index-title"><h2 id="map-index-title">学科分区与知识点</h2>
      <p class="muted">导图收录站内专题与常见交叉方向。带「关联阅读」的矩形可打开对应材料。标有「导图概览」的主题提供概念索引与上下游联系。范围以主干知识与代表性方向为主，便于逐层展开。</p>
      <nav class="map-group-nav" aria-label="跳到学科分区">{group_links}</nav>
      <div class="map-controls map-js"><div><label for="map-query">查找主题或知识点</label><input id="map-query" type="search" placeholder="例如：傅里叶、能带、Maxwell、输运"></div><div><label for="map-group-filter">学科分区</label><select id="map-group-filter"><option value="all">全部分区</option>{options}</select></div><button type="button" class="secondary" id="map-clear">清除筛选</button></div>
      <p id="map-count" class="hint map-js" role="status">显示 {len(topics)} 个主题</p><p id="map-empty" class="notice" hidden>没有匹配的知识点。试试更短的关键词，或清除分区筛选。</p>
    </section>
    <div class="map-groups">{chr(10).join(sections)}</div>
  </div>
</main>
<footer><div class="wrap"><p>物理学综合思维导图</p><a href="https://github.com/illudew/illudew.github.io/issues">补充知识点或修正联系 ↗</a></div></footer>
<script type="application/json" id="map-data">{catalog}</script>
</body></html>
'''


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--check", action="store_true", help="verify the published HTML matches the catalog")
    args = parser.parse_args()
    output = ROOT / "physics-map.html"
    html = render()
    if args.check:
        if output.read_text(encoding="utf-8") != html:
            parser.exit(1, "physics-map.html is stale. Run tools/build_physics_map.py.\n")
    else:
        output.write_text(html, encoding="utf-8")
