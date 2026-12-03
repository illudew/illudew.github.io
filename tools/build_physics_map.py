"""Build the physics concept map and its text index from the concept catalog."""

import argparse
from collections import defaultdict
from graphlib import TopologicalSorter
from html import escape
import json
from pathlib import Path
import re
import subprocess

ROOT = Path(__file__).resolve().parents[1]
COLORS = {
    "jade": "#38735c", "teal": "#276f75", "blue": "#3c6391",
    "amber": "#896215", "violet": "#71528c", "rose": "#945567",
}
KINDS = {
    "axiom": "数学公理", "law": "物理定律／公设", "def": "定义",
    "theorem": "数学定理", "model": "模型与近似", "derived": "推导结果",
    "evidence": "实验与证据",
}
BASIS_LABELS = {
    "def": "定义用到", "law": "表述用到", "model": "建模用到", "evidence": "测量用到",
}
EDGE_LABELS = {"application": "应用", "analogy": "类比"}
STARTS = ("light-wavelength", "double-slit", "single-slit",
          "angular-momentum", "wavefunction", "energy-band")


def rows(name):
    for number, raw in enumerate((ROOT / "data" / name).read_text(encoding="utf-8").splitlines(), 1):
        line = raw.strip()
        if line and not line.startswith("#"):
            yield number, [field.strip() for field in line.split("|")]


def read_catalog():
    zones, nodes, edges = {}, {}, {}
    zone = None
    for number, fields in rows("physics-topics.txt"):
        if not re.fullmatch(r"@?[a-z0-9-]+", fields[0]):
            raise ValueError(f"physics-topics.txt:{number}: invalid ID")
        if fields[0].startswith("@"):
            if len(fields) != 3:
                raise ValueError(f"physics-topics.txt:{number}: expected three zone fields")
            zone, title, color = fields[0][1:], fields[1], fields[2]
            if zone in zones or not title or color not in COLORS:
                raise ValueError(f"Invalid or duplicate zone: {zone}")
            zones[zone] = {"id": zone, "title": title, "color": COLORS[color], "nodes": []}
            continue
        if len(fields) != 8:
            raise ValueError(f"physics-topics.txt:{number}: expected eight concept fields")
        node, kind, title, formula, proof, scope, parent_ids, href = fields
        if node in nodes or zone is None or kind not in KINDS or not all((title, formula, proof, scope)):
            raise ValueError(f"Invalid, duplicate, or ungrouped concept: {node}")
        parents = parent_ids.split(",") if parent_ids else []
        if len(parents) != len(set(parents)) or node in parents:
            raise ValueError(f"Repeated or self-referential dependency: {node}")
        if not parents and kind != "axiom":
            raise ValueError(f"Expected a direct basis for {node}")
        if kind == "axiom" and parents:
            raise ValueError(f"A mathematical axiom must be an explicit root: {node}")
        if href and (href.startswith("//") or not re.fullmatch(r"[/a-zA-Z0-9.#_-]+", href)):
            raise ValueError(f"Invalid reading link: {href}")
        nodes[node] = {"id": node, "kind": kind, "title": title, "formula": formula,
                       "proof": proof, "scope": scope, "href": href, "zone": zone, "parents": parents}
        zones[zone]["nodes"].append(node)

    for node in nodes.values():
        for parent in node["parents"]:
            if parent not in nodes:
                raise ValueError(f'{node["id"]} references unknown basis: {parent}')
            edge = {"from": parent, "to": node["id"], "kind": "basis",
                    "label": BASIS_LABELS.get(node["kind"], "推导依据"), "note": ""}
            edges[parent, node["id"]] = edge
    # A formula can only be traced back to the basis, never itself.
    list(TopologicalSorter({node_id: node["parents"] for node_id, node in nodes.items()}).static_order())

    for number, fields in rows("physics-relations.txt"):
        if len(fields) != 4:
            raise ValueError(f"physics-relations.txt:{number}: expected four relation fields")
        source, target, kind, note = fields
        if source not in nodes or target not in nodes or source == target or not note:
            raise ValueError(f"Invalid connection: {source} → {target}")
        pair = source, target
        if kind == "basis" and pair in edges and edges[pair]["kind"] == "basis" and not edges[pair]["note"]:
            edges[pair]["note"] = note
        elif kind in EDGE_LABELS and pair not in edges:
            edges[pair] = {"from": source, "to": target, "kind": kind, "label": EDGE_LABELS[kind], "note": note}
        else:
            raise ValueError(f"Duplicate connection or missing corresponding basis: {source} → {target}")
    if not set(STARTS) <= nodes.keys() or any(not zone["nodes"] for zone in zones.values()):
        raise ValueError("Missing starter concept or empty zone")
    return zones, nodes, list(edges.values())


def concept_link(node):
    return f'<a href="#concept-{node["id"]}">{escape(node["title"])}</a>'


INLINE_MATH = re.compile(r"\$([^$\n]+)\$")


def read_formulas(nodes):
    formulas = {}
    for number, fields in rows("physics-formulas.txt"):
        if len(fields) != 2 or fields[0] in formulas:
            raise ValueError(f"physics-formulas.txt:{number}: expected a unique ID and its LaTeX")
        formulas[fields[0]] = fields[1].split(";")
    if formulas.keys() != nodes.keys() or any(not part.strip() for parts in formulas.values() for part in parts):
        raise ValueError(f"Formula coverage error: {formulas.keys() ^ nodes.keys()}")
    return formulas


def render_math(formulas, nodes, edges):
    expressions = {part for parts in formulas.values() for part in parts}
    for node in nodes.values():
        expressions.update(INLINE_MATH.findall(node["proof"]))
        expressions.update(INLINE_MATH.findall(node["scope"]))
    for edge in edges:
        expressions.update(INLINE_MATH.findall(edge["note"]))
    ordered = sorted(expressions)
    result = subprocess.run(["node", ROOT / "tools" / "render_physics_math.cjs"],
                            input=json.dumps(ordered), text=True, stdout=subprocess.PIPE, check=True)
    return dict(zip(ordered, json.loads(result.stdout), strict=True))


def render_prose(prose, math):
    parts = INLINE_MATH.split(prose)
    return "".join(math[part] if i % 2 else escape(part) for i, part in enumerate(parts))


def render_index(zones, nodes, edges, formulas, math):
    neighbors = defaultdict(list)
    for edge in edges:
        neighbors[edge["from"]].append((edge["to"], "→", edge))
        neighbors[edge["to"]].append((edge["from"], "←", edge))
    sections = []
    for zone in zones.values():
        articles = []
        for node_id in zone["nodes"]:
            node = nodes[node_id]
            refs = ''.join(
                f'<li>{direction} {edge["label"]} · {concept_link(nodes[other])}'
                f'{("。"+edge["note_html"]) if edge["note"] else ""}</li>'
                for other, direction, edge in neighbors[node_id]
            )
            reading = f'<a href="{escape(node["href"], quote=True)}">课程阅读 ↗</a>' if node["href"] else ""
            formula = " ".join(f'<span class="map-equation">{math[part]}</span>' for part in formulas[node_id])
            articles.append(f'''<article id="concept-{node_id}" class="concept-record">
  <h4>{escape(node["title"])} <small>{KINDS[node["kind"]]}</small></h4>
  <p class="map-formula">{formula}</p>
  <p class="concept-proof">{render_prose(node["proof"], math)}</p>
  <p class="hint">条件：<span class="concept-scope">{render_prose(node["scope"], math)}</span></p>
  <details><summary>相连的概念</summary><ul>{refs}</ul></details>{reading}
</article>''')
        sections.append(f'''<details id="index-{zone["id"]}">
  <summary>{escape(zone["title"])}（{len(articles)}）</summary>
  <div class="concept-records">{chr(10).join(articles)}</div>
</details>''')
    return '\n'.join(sections)


def render():
    zones, nodes, edges = read_catalog()
    formulas = read_formulas(nodes)
    math = render_math(formulas, nodes, edges)
    for node_id, node in nodes.items():
        node["latex"] = " ".join(formulas[node_id])
    for edge in edges:
        if edge["note"]:
            edge["note_html"] = render_prose(edge["note"], math)
    catalog = json.dumps({"zones": zones, "nodes": nodes, "edges": edges, "kinds": KINDS},
                         ensure_ascii=False, separators=(",", ":")).replace("<", "\\u003c")
    starts = ''.join(f'<button type="button" class="map-chip" data-select="{key}">{escape(nodes[key]["title"])}</button>'
                     for key in STARTS)
    return f'''<!doctype html>
<!-- Generated by tools/build_physics_map.py. Edit the concept and relation files in data/. -->
<html lang="zh-CN">
<head>
  <meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
  <meta name="description" content="可缩放的物理学概念图，从公式、定义和公设追溯物理推导。">
  <title>物理学综合思维导图 · 一生的物理</title>
  <link rel="stylesheet" href="assets/site.css"><link rel="stylesheet" href="assets/physics-map.css?v=3">
  <script src="assets/physics-map.js?v=3" type="module"></script>
</head>
<body>
<a class="skip" href="#main">跳到正文</a>
<header><div class="wrap"><a class="brand" href="./"><b>E</b><span>一生的物理<small>OBSERVE · THINK · RETURN</small></span></a>
<nav class="nav" aria-label="主导航"><a href="./">首页</a><a href="learn.html">开始学习</a><a href="physics-map.html" aria-current="page">物理导图</a><a href="resources.html">知识与子站</a><a href="journal.html">我的问题簿</a></nav></div></header>
<main id="main">
  <section class="map-hero"><div class="map-wrap">
    <div><h1>物理学综合思维导图</h1><p>从波长、角动量、波函数或能带出发，沿箭头追溯每个公式的定义、定律与推导条件。</p></div>
    <dl class="map-stats"><div><dt>分区</dt><dd>{len(zones)}</dd></div><div><dt>知识点</dt><dd>{len(nodes)}</dd></div><div><dt>连接</dt><dd>{len(edges)}</dd></div></dl>
  </div></section>
  <div class="map-wrap">
    <section class="map-app" id="map-app" aria-label="物理概念画布" hidden>
      <div class="map-toolbar">
        <div class="map-search">
          <label for="map-query">查找知识点</label>
          <input id="map-query" type="search" placeholder="波长、L=r×p、薛定谔…" autocomplete="off" aria-controls="map-results">
          <div class="map-results" id="map-results" hidden></div>
        </div>
        <div class="map-view-control"><span>画布视图</span>
          <div class="map-modes" role="group" aria-label="画布视图"><button type="button" data-mode="all">全图</button><button type="button" data-mode="direct">直接相连</button><button type="button" data-mode="trace">追溯依据</button></div>
        </div>
        <div class="map-zone-control"><label for="map-zone">定位分区</label><select id="map-zone"><option value="">选择分区</option>{''.join(f'<option value="{zone["id"]}">{escape(zone["title"])}</option>' for zone in zones.values())}</select></div>
      </div>
      <div class="map-starters" aria-label="从这些概念开始">{starts}</div>
      <div class="map-workspace">
        <section class="map-board" aria-labelledby="map-board-title">
          <div class="map-board-head">
            <div><h2 id="map-board-title" tabindex="-1">概念图</h2><p id="map-graph-status" role="status"></p></div>
            <div class="map-board-actions">
              <button type="button" id="map-expand-catalog" class="map-text-button" aria-expanded="false" aria-controls="map-catalog" hidden>展开全部知识点</button>
              <button type="button" id="map-all-zones" class="map-text-button" hidden>← 全部分区</button>
              <label id="map-depth-control" hidden><span>展开依据</span><select id="map-depth"><option value="2">近两层</option><option value="4">近四层</option><option value="all">全部层级</option></select></label>
              <button type="button" id="map-open-formula" class="map-text-button" hidden>查看公式 ↓</button>
            </div>
          </div>
          <div id="map-catalog" hidden></div>
          <p class="map-sr" id="map-gestures">拖动画布移动。用加减按钮缩放。画布获焦时可用方向键移动、加减键缩放、0 键适配视图。选中概念可在说明区域浏览连接。</p>
          <div class="map-viewport" id="map-viewport" role="region" aria-label="可拖动和缩放的概念图" aria-describedby="map-gestures" tabindex="0" hidden>
            <canvas id="map-edges" aria-hidden="true"></canvas><div id="map-world"></div>
          </div>
          <div class="map-board-foot" id="map-board-foot" hidden>
            <div class="map-legend" aria-label="连线图例"><span class="basis">直接依据</span><span class="application">应用</span><span class="analogy">类比</span></div>
            <div class="map-zoom" role="group" aria-label="画布缩放"><button type="button" id="map-out" aria-label="缩小">−</button><output id="map-scale">100%</output><button type="button" id="map-in" aria-label="放大">+</button><button type="button" id="map-fit">适配</button></div>
          </div>
        </section>
        <aside class="map-inspector" id="map-details" aria-labelledby="map-selected-title" hidden>
          <div class="map-inspector-body" id="map-inspector"></div>
        </aside>
      </div>
      <p class="map-hint" id="map-hint" hidden></p>
    </section>
    <section class="map-index" id="map-index" aria-labelledby="map-index-title">
      <h2 id="map-index-title">文字索引</h2>
      <p>按分区展开每个概念的公式、依据和适用条件。地图覆盖主干知识与代表性例子。</p>
      {render_index(zones, nodes, edges, formulas, math)}
    </section>
  </div>
</main>
<footer><div class="wrap"><p>公式使用节点中标明的符号约定与条件。</p><a href="https://github.com/illudew/illudew.github.io/issues">补充或修正概念 ↗</a></div></footer>
<script type="application/json" id="map-data">{catalog}</script>
</body></html>
'''


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--check", action="store_true", help="verify that the current HTML matches the catalog")
    args = parser.parse_args()
    output = ROOT / "physics-map.html"
    html = render()
    if args.check:
        if output.read_text(encoding="utf-8") != html:
            parser.exit(1, "physics-map.html is stale. Run tools/build_physics_map.py.\n")
    else:
        output.write_text(html, encoding="utf-8")
