"""
Verkleinert die Dateien, die die App lädt, nach min/ (Kommentare, Einrückung,
überflüssige Leerzeichen und Zeilenumbrüche raus). Die lesbaren Quellen in js/
und style.css bleiben unverändert – nur sie werden bearbeitet.

Aufruf (im Projektordner):  python werkzeuge/verkleinern.py

Vorsichtig statt aggressiv: Zeichenketten, Template-Strings und reguläre
Ausdrücke werden unverändert übernommen, Zeilenumbrüche bleiben überall dort,
wo JavaScript sonst ein Semikolon anders einfügen könnte. min/quellen.json
merkt sich die Prüfsummen der Quellen – die Prüfseite meldet, wenn jemand
vergessen hat, neu zu verkleinern.
"""
import gzip
import hashlib
import json
import pathlib
import re
import sys

WURZEL = pathlib.Path(__file__).resolve().parent.parent
ZIEL = WURZEL / 'min'
JS = ['main', 'zeichnen', 'spiel', 'erkennung', 'hoeren', 'hoerer-worker', 'mikro-worklet', 'aufnahme',
      'klang', 'notation', 'midi', 'lieder', 'uebungen', 'combo']

BACKSLASH = chr(92)
NL = chr(10)
# Nach diesen Zeichen bzw. Wörtern beginnt ein „/“ einen regulären Ausdruck (sonst: Division)
REGEX_NACH_ZEICHEN = set('(,=:[!&|?{};+-*%<>~^')
REGEX_NACH_WORT = {'return', 'typeof', 'case', 'do', 'else', 'in', 'of', 'new', 'delete', 'void', 'throw',
                   'instanceof', 'yield', 'await'}


def wortzeichen(ch):
    return ch.isalnum() or ch in '_$' or ch == BACKSLASH or ord(ch) > 127


def braucht_leerzeichen(a, b):
    """Muss zwischen den Zeichen a und b ein Leerzeichen bleiben?"""
    if wortzeichen(a) and wortzeichen(b):
        return True              # return x, typeof y, const z
    if a in '+-' and b in '+-':
        return True              # a + +b, a - -b, a + ++b
    if a == '/' and b in '/*':
        return True              # sonst entstünde ein Kommentar
    return False


def verkleinere_js(q):
    aus = []
    i, n = 0, len(q)
    klammern = []                # Tiefe der { } innerhalb von ${ … } je offenem Template-String
    leer = [False]               # ein Leerzeichen steht noch aus
    umbruch = [False]            # ein Zeilenumbruch steht noch aus

    def schreibe(t):
        """Code schreiben: ausstehendes Leerzeichen bzw. Zeilenumbruch nur, wo nötig."""
        if umbruch[0]:
            umbruch[0] = False
            leer[0] = False
            # Umbrüche nach { ; , ( [ und vor } ) ] , ; . ändern nie, wie Semikolons eingefügt werden
            if aus and not (aus[-1][-1] in '{;,([' or t[0] in '})],;.'):
                aus.append(NL)
        if leer[0]:
            leer[0] = False
            if aus and braucht_leerzeichen(aus[-1][-1], t[0]):
                aus.append(' ')
        aus.append(t)

    def letztes_zeichen():
        k = len(aus) - 1
        ende = k
        while k >= 0 and len(aus[k]) == 1 and wortzeichen(aus[k]):
            k -= 1
        wort = ''.join(aus[k + 1:ende + 1]) if ende > k else ''
        return wort, (aus[ende][-1] if ende >= 0 else '')

    def template_rest(i):
        """Kopiert den Text eines Template-Strings bis zum ` oder bis ${ (dann wieder Code)."""
        while i < n:
            d = q[i]
            if d == BACKSLASH:
                aus.append(q[i:i + 2]); i += 2; continue
            if d == '`':
                aus.append('`'); return i + 1
            if d == '$' and i + 1 < n and q[i + 1] == '{':
                aus.append('${'); klammern.append(0); return i + 2
            aus.append(d); i += 1
        raise ValueError('Template-String nicht geschlossen')

    while i < n:
        c = q[i]
        if c in '\'"':                                    # Zeichenkette
            j = i + 1
            while q[j] != c:
                j += 2 if q[j] == BACKSLASH else 1
            schreibe(q[i:j + 1]); i = j + 1; continue
        if c == '`':                                      # Template-String
            schreibe('`'); i = template_rest(i + 1); continue
        if klammern and c == '}' and klammern[-1] == 0:  # Ende von ${ … }
            klammern.pop()
            schreibe('}'); i = template_rest(i + 1); continue
        if klammern and c == '{':
            klammern[-1] += 1
        elif klammern and c == '}':
            klammern[-1] -= 1
        if c == '/' and i + 1 < n and q[i + 1] == '/':    # Zeilenkommentar
            while i < n and q[i] != NL:
                i += 1
            continue
        if c == '/' and i + 1 < n and q[i + 1] == '*':    # Blockkommentar
            j = q.index('*/', i + 2)
            if NL in q[i:j]:
                umbruch[0] = True
            else:
                leer[0] = True
            i = j + 2; continue
        if c == '/':                                      # regulärer Ausdruck oder Division?
            wort, zeichen = letztes_zeichen()
            if not aus or zeichen in REGEX_NACH_ZEICHEN or wort in REGEX_NACH_WORT:
                j, klasse = i + 1, False
                while True:
                    d = q[j]
                    if d == BACKSLASH: j += 2; continue
                    if d == '[': klasse = True
                    elif d == ']': klasse = False
                    elif d == '/' and not klasse: break
                    elif d == NL: raise ValueError(f'Regulärer Ausdruck ohne Ende bei Zeichen {i}')
                    j += 1
                j += 1
                while j < n and q[j].isalpha():
                    j += 1
                schreibe(q[i:j]); i = j; continue
        if c in ' \t\r':
            if aus and not umbruch[0]:
                leer[0] = True
            i += 1; continue
        if c == NL:
            if aus:
                umbruch[0] = True
            i += 1; continue
        schreibe(c); i += 1
    return ''.join(aus).strip() + NL


def verkleinere_css(q):
    q = re.sub(r'/\*.*?\*/', '', q, flags=re.S)
    zeilen = [z.strip() for z in q.splitlines()]
    q = NL.join(z for z in zeilen if z)
    q = re.sub(r'\s*\{\s*', '{', q)
    q = re.sub(r'\s*\}\s*', '}', q)
    q = re.sub(r';\s+', ';', q)
    q = re.sub(r',\s+', ',', q)
    q = re.sub(r':\s+', ':', q)     # nur nach dem Doppelpunkt – davor kann er zum Selektor gehören
    q = q.replace(';}', '}')
    return q.strip() + NL


def main():
    ZIEL.mkdir(exist_ok=True)
    quellen = {}
    roh = klein = roh_gz = klein_gz = 0
    for name in JS + ['style']:
        pfad = WURZEL / ('style.css' if name == 'style' else f'js/{name}.js')
        text = pfad.read_text(encoding='utf-8').replace('\r\n', NL)
        neu = verkleinere_css(text) if name == 'style' else verkleinere_js(text)
        ziel = ZIEL / ('style.css' if name == 'style' else f'{name}.js')
        ziel.write_text(neu, encoding='utf-8', newline=NL)
        rel = pfad.relative_to(WURZEL).as_posix()
        quellen[rel] = hashlib.sha256(text.encode('utf-8')).hexdigest()
        roh += len(text.encode()); klein += len(neu.encode())
        roh_gz += len(gzip.compress(text.encode(), 9)); klein_gz += len(gzip.compress(neu.encode(), 9))
    (ZIEL / 'quellen.json').write_text(json.dumps(quellen, indent=1, sort_keys=True) + NL, encoding='utf-8', newline=NL)
    print(f'{len(quellen)} Dateien: {roh / 1024:.1f} -> {klein / 1024:.1f} KB, '
          f'gzip {roh_gz / 1024:.1f} -> {klein_gz / 1024:.1f} KB')


if __name__ == '__main__':
    sys.exit(main())
