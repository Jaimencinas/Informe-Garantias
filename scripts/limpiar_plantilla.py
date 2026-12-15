import re, sys, zipfile
src, dst = sys.argv[1], sys.argv[2]
zin = zipfile.ZipFile(src)
s = zin.read('xl/worksheets/sheet1.xml').decode()
vaciar = ['C14','K14','C15','K15','C16','K16','C19','K19','C20','K20','C21','K21','B9','K9','B11',
          'C25','C26','C29','C31','C32','G25','G26','G29','G31','G32',
          'K25','K26','K28','K30','K31','K32','K33','K34','B37','B39','B41','B43']
def celda(ref):
    return re.compile(r'<c r="%s"([^>]*?)(?:/>|>(.*?)</c>)' % ref, re.S)
for r in vaciar:
    m = celda(r).search(s)
    if not m: print('falta', r); continue
    attrs = re.sub(r'\s+t="[^"]*"', '', m.group(1))
    s = s[:m.start()] + '<c r="%s"%s/>' % (r, attrs) + s[m.end():]
# notas de Jaime (columnas N..U y M37..M48): se eliminan las celdas
def quitar_notas(match):
    ref = match.group(1)
    col = re.match(r'[A-Z]+', ref).group(0); fila = int(ref[len(col):])
    if col in ('N','O','P','Q','R','S','T','U') or (col == 'M' and 33 <= fila <= 48):
        return ''
    return match.group(0)
s = re.sub(r'<c r="([A-Z]+\d+)"[^>]*?(?:/>|>.*?</c>)', quitar_notas, s, flags=re.S)
for rng in ['M37:R38','M39:R40','M41:R42','M43:R48','N33:T34','S37:S39','S40:S41']:
    s = s.replace('<mergeCell ref="%s"/>' % rng, '')
cnt = len(re.findall(r'<mergeCell ', s))
s = re.sub(r'<mergeCells count="\d+"', '<mergeCells count="%d"' % cnt, s)
# fórmulas sin valor guardado → Excel recalcula al abrir
s = re.sub(r'(<f>[^<]*</f>)<v>[^<]*</v>', r'\1', s)
w = zin.read('xl/workbook.xml').decode()
if 'calcPr' in w:
    w = re.sub(r'<calcPr([^/]*)/>', lambda m: '<calcPr' + re.sub(r'\s*fullCalcOnLoad="[^"]*"', '', m.group(1)) + ' fullCalcOnLoad="1"/>', w)
else:
    w = w.replace('</workbook>', '<calcPr fullCalcOnLoad="1"/></workbook>')
zout = zipfile.ZipFile(dst, 'w', zipfile.ZIP_DEFLATED)
for i in zin.infolist():
    if i.filename == 'xl/calcChain.xml': continue
    d = zin.read(i.filename)
    if i.filename == 'xl/worksheets/sheet1.xml': d = s.encode()
    elif i.filename == 'xl/workbook.xml': d = w.encode()
    elif i.filename == '[Content_Types].xml': d = re.sub(r'<Override PartName="/xl/calcChain.xml"[^>]*/>', '', d.decode()).encode()
    elif i.filename == 'xl/_rels/workbook.xml.rels': d = re.sub(r'<Relationship [^>]*calcChain[^>]*/>', '', d.decode()).encode()
    zout.writestr(i, d)
zout.close()
print('ok', cnt, 'merges')
