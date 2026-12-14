import pathlib as P
def read(f):return P.Path(f).read_text()
s=read('template.html').replace('/*STYLE*/',read('style.css')).replace('/*JS*/',read('pieces.js')+read('app.js')).replace('REPLACE_GAME_TREE',read('tree.json'))
P.Path('return-match.html').write_text(s)
print(len(s.encode()))
