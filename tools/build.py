import json,re,sys,collections
D=sys.argv[1]; OUT=sys.argv[2]
NUM=re.compile(r'(?<![\d.#])[+-]?(?:#|\d+(?:\.\d+)?)')
def key(s):
    k=NUM.sub('#',s)
    return re.sub(r'[ \t　]+','',k)
def mask(s):
    return ''.join('1' if m.group(0).lstrip('+-')=='#' else '0' for m in NUM.finditer(s))
def load(f):
    r=collections.OrderedDict()
    for l in open(f,encoding='utf8'):
        d=json.loads(l)
        arr=d['stats'] if 'stats' in d else [d]
        for s in arr:
            if 'matchers' not in s: continue
            r.setdefault(s['ref'],[]).append(s)
    return r
en=load(f'{D}/en.stats.ndjson'); zh=load(f'{D}/cmn-Hant.stats.ndjson')
stats={}; prio={}
statsEn={}; prioEn={}
def ispseudo(s):
    ids=(s.get('trade') or {}).get('ids') or {}
    return all(k in('pseudo',) for k in ids) or 'mercenary' in s
for ref,zl in zh.items():
    if ref not in en: continue
    for zs,es in zip(zl,en[ref]):
        zm=zs['matchers']; em=es['matchers']
        for i,m in enumerate(zm):
            cand=None
            if i<len(em) and em[i].get('negate')==m.get('negate') and em[i].get('value')==m.get('value'): cand=em[i]
            else:
                for x in em:
                    if x.get('negate')==m.get('negate') and x.get('value')==m.get('value'): cand=x;break
            if not cand:
                for x in em:
                    if x.get('negate')==m.get('negate'): cand=x;break
            if not cand: continue
            p=(2 if ispseudo(zs) else 0)+(1 if 'value' in m else 0)
            k=key(m['string']).strip()
            if not k: continue
            ke=key(cand['string']).strip()
            if ke and not (ke in statsEn and prioEn[ke]<=p):
                mke=mask(cand['string']); zt=m['string'].strip()
                if 'value' in m: mke='0'*len(mke)
                statsEn[ke]=[zt,mke] if '0' in mke else [zt]
                prioEn[ke]=p
            if k in stats and prio[k]<=p: continue
            mk=mask(m['string'])
            # english number placeholders must equal count of '1' in mask unless value-matcher
            entpl=cand['string'].strip()
            if 'value' in m: mk='0'*len(mk)
            stats[k]=[entpl,mk] if '0' in mk else [entpl]
            prio[k]=p
bases={};uniques={};gems={}
for l,e in zip(open(f'{D}/cmn-Hant.items.ndjson',encoding='utf8'),[None]*99999):
    d=json.loads(l)
    ns=d['namespace']
    if 'name' not in d or 'refName' not in d: continue
    if ns=='ITEM': bases[d['name']]=d['refName']
    elif ns=='UNIQUE': uniques[d['name']]=[d['refName'],d['unique'].get('base','')]
    elif ns=='GEM': gems[d['name']]=d['refName']
    elif ns=='DIVINATION_CARD': bases[d['name']]=d['refName']
import os
viscera=json.load(open(f'{D}/viscera.json',encoding='utf8')) if os.path.exists(f'{D}/viscera.json') else {}
json.dump({'stats':stats,'bases':bases,'uniques':uniques,'gems':gems,'viscera':viscera,'statsEn':statsEn},open(OUT,'w',encoding='utf8'),ensure_ascii=False,separators=(',',':'))
print(len(stats),len(bases),len(uniques),len(gems),len(viscera),len(statsEn))
