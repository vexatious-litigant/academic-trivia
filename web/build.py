"""Compile the web edition. Run from the repository root after npm ci --prefix web."""
import ast, base64, hashlib, json, re
from pathlib import Path
from html import escape

src = Path('web')
out = Path('docs')
out.mkdir(exist_ok=True)
deps = src/'node_modules'
data = {n.targets[0].id:ast.literal_eval(n.value) for n in ast.parse(Path('backend/seed_data.py').read_text()).body if isinstance(n,ast.Assign) and n.targets[0].id in ['SEED','CATEGORIES']}
bank = data['SEED']
labels = {k:l for k,l,_ in data['CATEGORIES']}
bank['philosophy'].append((1,'Which branch of philosophy studies questions of right and wrong?', 'Ethics',['Moral philosophy'],['Logic','Aesthetics','Metaphysics']))
bank['awards'].append((5,'Which composer of Oklahoma! and Carousel was the first person to win an Emmy, Grammy, Oscar and Tony?', 'Richard Rodgers',['Rodgers'],['Stephen Sondheim','Leonard Bernstein','Irving Berlin']))
bank['contemporary'].append((5,'Which author coined the term “cyberspace” and popularized it in the novel Neuromancer?', 'William Gibson',['Gibson'],['Neal Stephenson','Philip K. Dick','Bruce Sterling']))
for row in (src/'capitals.txt').read_text().splitlines():
    level, place, capital, *others = row.split('|')
    bank['geography'].append((int(level),f'What is the capital of {place}?',capital,[],others))

questions = {}
prompts = set()
def add_question(k, level, question, answer, aliases, others, explanation=''):
    if k not in labels or type(level) is not int or level not in range(1, 6):
        raise ValueError(f'Invalid category or level: {question}')
    if not all(isinstance(x, str) and x.strip() for x in [question, answer, *aliases, *others]):
        raise ValueError(f'Empty or invalid question field: {question}')
    if not isinstance(explanation, str):
        raise ValueError(f'Invalid explanation: {question}')
    wrong = {x.strip().casefold() for x in others}
    if len(others) != 3 or len(wrong) != 3 or any(x.strip().casefold() in wrong for x in [answer, *aliases]):
        raise ValueError(f'Ambiguous multiple choice answers: {question}')
    prompt = ' '.join(question.casefold().split())
    qid = hashlib.sha256(question.encode()).hexdigest()[:16]
    if prompt in prompts or qid in questions:
        raise ValueError(f'Duplicate prompt: {question}')
    prompts.add(prompt)
    questions[qid] = dict(id=qid,cat=k,level=level,q=question,a=answer,aliases=aliases,wrong=others)
    if explanation:
        questions[qid]['explanation'] = explanation

for k, items in bank.items():
    assert {row[0] for row in items} == {1,2,3,4,5}
    for level, question, answer, aliases, others in items:
        add_question(k, level, question, answer, aliases, others)
for row in json.loads((src/'questions.json').read_text(encoding='utf-8')):
    add_question(row['category'], row['level'], row['question'], row['answer'],
                 row['aliases'], row['distractors'], row.get('explanation', ''))
def js(x):
    return json.dumps(x,ensure_ascii=False,separators=(',',':')).replace('</','<\\/')
def b64(path):
    return base64.b64encode(path.read_bytes()).decode()
fonts=''
licenses=[]
for name,weight in [('dm-sans',400),('dm-sans',600),('cormorant-garamond',700)]:
    d=deps/'@fontsource'/name
    raw=b64(d/'files'/f'{name}-latin-{weight}-normal.woff2')
    fonts+=f'@font-face{{font-family:{name};font-weight:{weight};font-display:swap;src:url(data:font/woff2;base64,{raw}) format("woff2")}}'
    if (d/'LICENSE').read_text() not in licenses: licenses.append((d/'LICENSE').read_text())
icons={}
for name in (src/'icons.txt').read_text().split():
    svg=(deps/'lucide-static'/'icons'/f'{name}.svg').read_text()
    icons[name]=re.search(r'<svg[^>]*>(.*)</svg>',svg,re.S)[1].strip()
licenses.append((deps/'lucide-static'/'LICENSE').read_text())
html=(src/'shell.html').read_text().replace('/*STYLE*/',fonts+(src/'style.css').read_text()).replace('/*DATA*/',f'const labels={js(labels)}, questions={js(questions)}, icons={js(icons)};').replace('/*GAME*/',(src/'game.js').read_text()).replace('<!--LICENSES-->',escape('\n'.join(licenses)))
(out/'index.html').write_text(html)
(out/'.nojekyll').write_text('')
for file in ['app.webmanifest','mark.svg']:
    (out/file).write_bytes((src/file).read_bytes())
version=hashlib.sha256(b''.join((out/f).read_bytes() for f in ['index.html','app.webmanifest','mark.svg'])).hexdigest()[:16]
(out/'sw.js').write_text((src/'sw.js').read_text().replace('VERSION',version))
print(len(questions),'questions in',len(labels),'subjects',version)
