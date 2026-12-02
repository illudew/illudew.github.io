"""Validate local route targets, including sibling site resources when present."""
from functools import lru_cache
from html.parser import HTMLParser
from pathlib import Path
from urllib.parse import urlsplit, unquote

ROOT = Path(__file__).resolve().parents[1]
PAGES = ['index.html','learn.html','journal.html','resources.html','blueprint.html','physics-map.html']
class Links(HTMLParser):
    def __init__(self):
        super().__init__(); self.targets=[]; self.ids=[]
    def handle_starttag(self,tag,attrs):
        attrs=dict(attrs)
        if 'id' in attrs: self.ids.append(attrs['id'])
        for key in ('href','src'):
            if key in attrs: self.targets.append(attrs[key])

@lru_cache(maxsize=None)
def parse(path):
    parser = Links()
    parser.feed(path.read_text(encoding='utf-8'))
    return parser

errors=[]; checked=0; skipped=0
for name in PAGES:
    path=ROOT/name
    parser=parse(path)
    assert len(parser.ids)==len(set(parser.ids)), f'duplicate IDs: {name}'
    for target in parser.targets:
        url=urlsplit(target)
        if url.scheme or url.netloc: continue
        if url.path.startswith('/'):
            local=(ROOT/'index.html') if url.path=='/' else ROOT.parent/unquote(url.path.lstrip('/'))
            if not (ROOT.parent/url.path.strip('/').split('/')[0]).exists() and url.path!='/':
                skipped+=1; continue
        else:
            local=path.parent/unquote(url.path) if url.path else path
        if local.is_dir(): local=local/'index.html'
        if not local.is_file(): errors.append(f'{name}: missing {target}'); continue
        if url.fragment:
            if unquote(url.fragment) not in parse(local).ids: errors.append(f'{name}: missing anchor {target}')
        checked+=1
assert not errors, '\n'.join(errors)
print(f'PASS: {checked} local targets; {skipped} sibling targets skipped because checkout absent')
