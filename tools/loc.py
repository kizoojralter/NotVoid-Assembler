import sys, yaml, json
def y(path):
    txt = open(path, encoding='utf-8').read()
    txt = txt.split('\n', 3)[3]  # drop %YAML, %TAG, --- !u! line
    return yaml.safe_load(txt)
def load(shared, loc):
    s = y(shared)['MonoBehaviour']
    ids = {str(e['m_Id']): e['m_Key'] for e in s['m_Entries']}
    l = y(loc)['MonoBehaviour']
    return {ids[str(e['m_Id'])]: e['m_Localized'] for e in l['m_TableData'] if str(e['m_Id']) in ids}
if __name__ == '__main__':
    base = sys.argv[1] if len(sys.argv) > 1 else 'Localization/Tables/'
    for t in ['Data', 'UI']:
        for lang in ['ko', 'en']:
            d = load(base + f'{t}/{t} Shared Data.asset', base + f'{t}/{t}_{lang}.asset')
            json.dump(d, open(f'{t}_{lang}.json', 'w'), ensure_ascii=False, indent=0)
            print(t, lang, len(d))
