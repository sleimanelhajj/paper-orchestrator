"""Rebuild the offline draft index. No network calls during app startup or packaging.
Usage from the repository root: python scripts/refresh_venues.py <cache-folder>
Data from OpenAlex (https://openalex.org), CC0. Cached records use a reduced schema.
"""
import collections
import json
import re
import sys
import time
import unicodedata
import urllib.parse
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1] / 'resources' / 'templates'
FIELDS = 'display_name,id,issn_l,host_organization_name,topics,counts_by_year,abbreviated_title,is_suspected_hijacked'


def page(cache, kind, number, year):
    folder = cache / ('oa' if kind == 'journal' else 'conf')
    folder.mkdir(parents=True, exist_ok=True)
    filename = folder / f'{number}.json'
    if filename.exists():
        return json.loads(filename.read_text(encoding='utf8'))
    filters = f'type:{kind},' + ('is_core:true,' if kind == 'journal' else '') + f'last_publication_year:>{year-1}'
    params = urllib.parse.urlencode(dict(filter=filters, per_page=100, page=number, sort='cited_by_count:desc', select=FIELDS))
    with urllib.request.urlopen('https://api.openalex.org/sources?' + params, timeout=90) as response:
        data = json.load(response)['results']
    for item in data:
        item['topics'] = [[t['field']['display_name'], t['subfield']['display_name'], t['display_name'], t['count']]
                          for t in item['topics'][:5]]
        item['recent'] = sum(y['works_count'] for y in item.pop('counts_by_year') if year <= y['year'] <= 2026)
    filename.write_text(json.dumps(data, ensure_ascii=False), encoding='utf8')
    time.sleep(0.5)
    return data


def norm(s):
    return ''.join(c for c in unicodedata.normalize('NFKD', s.lower()) if c.isalnum())


def clean(s):
    return ' '.join((s or '').split()).strip(' ,–-')


# Topical classifications are search aids, never claims about publisher requirements.
SPECIAL = {
    'Multidisciplinary': ['Science', 'Nature', 'Science Advances', 'Proceedings of the National Academy of Sciences',
                          'Scientific Reports', 'PLoS ONE', 'iScience', 'The Innovation', 'PNAS Nexus', 'Heliyon'],
    'Medicine': ['JAMA', 'BMJ', 'The Lancet', 'The BMJ', 'New England Journal of Medicine', 'Nature Medicine', 'BMJ Open'],
    'AI and machine learning': ['Machine Learning', 'Artificial Intelligence', 'Neural Networks', 'Neural Computation',
                                'Pattern Recognition', 'Neural Information Processing Systems', 'Artificial Intelligence Review']
}
CLASSIFY = [
    ('Bioinformatics', r'bioinformatic|computational biology|computational genomics|cheminformatics|biomedical informatics'),
    ('AI and machine learning', r'machine learning|computer vision|artificial intelligence|learning theory|deep learning|machine intelligence|natural language processing|computational linguistics|neural network|pattern recognition|data mining'),
    ('Computer Science', r'computer science|software engineering|cybersecurity|information retrieval|computer graphics|database systems|computing systems|programming languages|human.computer interaction|information systems|computer networks'),
    ('Nursing', r'nurs(?:e|ing)'),
    ('Veterinary', r'veterinar'),
    ('Dentistry', r'dentist|dental|orthodont'),
    ('Neuroscience', r'neurosci|neurobiol|neurophys|brain research'),
    ('Medicine', r'medicine|medical|clinical|cancer|surgery|oncology|public health|pediatri|psychiatr|cardiol|epidemiolog|radiology|hospital|^jama\b|^lancet|^the lancet'),
    ('Psychology', r'psycholog'),
    ('Social Sciences', r'\beducation|sociolog|political science|social sciences|public policy|criminolog'),
    ('Economics, Econometrics and Finance', r'economic|econometric|finance|banking'),
    ('Business, Management and Accounting', r'accounting|marketing|management studies|business'),
    ('Arts and Humanities', r'philosoph|literature|linguistics|art history|archaeolog|historical|history of'),
    ('Mathematics', r'mathemat|algebra|probability|statistics|statistical association|geometry|combinatorics'),
    ('Physics and Astronomy', r'physical review|optics|astrophys|physics|quantum|astronom|photonics'),
    ('Earth and Planetary Sciences', r'geophys|geolog|planetary|geoscien|oceanograph|meteorolog'),
    ('Chemical Engineering', r'chemical engineering'),
    ('Energy', r'\benergy|electric power|photovoltaic|solar cells'),
    ('Materials Science', r'materials|metallurg|ceramic|alloy'),
    ('Immunology and Microbiology', r'immunolog|microbiol|virology|bacteriolog'),
    ('Pharmacology, Toxicology and Pharmaceutics', r'pharma|toxicol|drug discovery'),
    ('Biochemistry, Genetics and Molecular Biology', r'biochem|genetic|genomic|molecular biol|cell biol|biological chemistry|proteomic'),
    ('Chemistry', r'chemistry|chemical society|chemie|catalysis'),
    ('Agricultural and Biological Sciences', r'agricultur|ecology|zoolog|botan|plant science|crop science|fish biology'),
    ('Environmental Science', r'environment|sustainability|pollution|climate'),
    ('Engineering', r'engineering|robotics|mechanical|telecommunication|electronics')
]
ALIASES = {
    'Conference of the European Chapter of the Association for Computational Linguistics': 'EACL',
    'Conference on Robot Learning': 'CoRL',
    'International AAAI Conference on Web and Social Media': 'ICWSM',
    'AAAI/ACM Conference on AI Ethics and Society': 'AIES',
    'IEEE Vehicular Technology Conference': 'VTC',
    'Proceedings of the American Control Conference': 'ACC',
    'International Conference on Artificial Intelligence and Statistics': 'AISTATS',
    'Proceedings - IEEE International Conference on Robotics and Automation/Proceedings': 'ICRA',
    'IEEE International Conference on Acoustics Speech and Signal Processing': 'ICASSP',
    'Proceedings - International Conference on Image Processing': 'ICIP',
    'International Conference on Communications': 'ICC',
    'IEEE Winter Conference on Applications of Computer Vision': 'WACV',
    'Annual Symposium on Foundations of Computer Science': 'FOCS',
    'Proceedings of the National Academy of Sciences': 'PNAS',
    'New England Journal of Medicine': 'NEJM',
    'IEEE Transactions on Pattern Analysis and Machine Intelligence': 'TPAMI',
    'Journal of the American Chemical Society': 'JACS',
    'International Conference on Software Engineering': 'ICSE',
    'International Conference on Very Large Data Bases': 'VLDB',
    'International Conference on Computational Linguistics': 'COLING',
    'Conference on Learning Theory': 'COLT',
    'International Conference on Medical Image Computing and Computer-Assisted Intervention': 'MICCAI'
}
SKIP = {
    'AAAI Conference on Artificial Intelligence', 'IEEE International Conference on Bioinformatics and Biomedicine (BIBM)',
    'Symposium', 'Annual Meeting', 'Conference', 'International Conference',
    'International Conference on Machine Learning', 'International Conference on Learning Representations',
    'Proceedings of the AAAI Conference on Artificial Intelligence', 'neural information processing systems',
    'International Joint Conference on Artificial Intelligence', 'ACM SIGKDD Conference on Knowledge Discovery and Data Mining (KDD)',
    'IEEE Computer Society Conference on Computer Vision and Pattern Recognition/Proceedings - IEEE Computer Society Conference on Computer Vision and Pattern Recognition/Proceedings',
    'Journal of Machine Learning Research', 'IEEE/ACM Transactions on Computational Biology and Bioinformatics',
    'PLoS Computational Biology', 'NAR Genomics and Bioinformatics', 'Transactions on Machine Learning Research',
    'Computers in Biology and Medicine', 'Briefings in Bioinformatics', 'Journal of Biomedical Informatics',
    'Nature Communications', 'Nature Methods', 'Bioinformatics', 'Bioinformatics Advances', 'Cell Systems',
    'Nature Machine Intelligence', 'Nucleic Acids Research', 'BMC Bioinformatics', 'Genome Biology', 'Patterns'
}


def classify(title, topics):
    name = title.lower()
    votes = collections.Counter()
    for field, subfield, _, count in topics:
        votes[field] += count
    field = next((k for k, v in SPECIAL.items() if title in v), None)
    field = field or next((k for k, exp in CLASSIFY if re.search(exp, name)), votes.most_common(1)[0][0])
    matches = [t for t in topics if t[0] == field or
               (field == 'AI and machine learning' and t[0] == 'Computer Science') or
               (field == 'Bioinformatics' and t[0] in ['Computer Science', 'Biochemistry, Genetics and Molecular Biology'])]
    sub = matches[0][1] if matches else ''
    focus = matches[0][2] if matches else ''
    if sub == field or 'miscellaneous' in sub.lower():
        sub = ''
    return field, sub, focus


def build(cache):
    result = []
    seen = {norm(s) for s in SKIP}
    ids = set()
    issns = set()
    for kind, pages, year in [('journal', 100, 2025), ('conference', 25, 2024)]:
        for n in range(1, pages + 1):
            records = page(cache, kind, n, year)
            for s in records:
                title = clean(s['display_name'])
                sid = s['id'].split('/')[-1]
                issn = s['issn_l'] if kind == 'journal' else None
                if not s['topics'] or s['is_suspected_hijacked'] or s['recent'] < 25 or sid in ids:
                    continue
                if len(title) < 2 or len(title) > 140 or re.search(r'[<>{}\\]|https?://|\ufffd', title, re.I):
                    continue
                if kind == 'journal':
                    if not issn or issn in issns or re.search(r'^(annual review|nature reviews|cochrane database|abstracts |advances in experimental medicine)|^current opinion in |conference series|symposium proceedings', title, re.I):
                        continue
                elif re.search(r'workshop|adjunct|extended abstracts|conference series|companion|Procedia|^proceedings of the conference - association|web of conferences|^AIP conference|^Proceedings of SPIE|^proceedings of the VLDB', title, re.I) or not re.search(r'conf\.?|symposium|meeting|congress|convention|summit|forum|interspeech|globecom|school on|conference', title, re.I):
                    continue
                title = re.sub(r'\.{3,}\s*|^\d{4}\s+|^Proceedings/', '', title)
                if 'conference' in title.lower() and kind == 'journal':
                    continue
                abbrev = ALIASES.get(title, clean(s['abbreviated_title']))
                title = re.sub(r'^(Proceedings - |Proceedings of (the )?)|/Proceedings$| proceedings$', '', title, flags=re.I)
                title = title.replace('Interspeech (USB)', 'Interspeech')
                if title == 'PLoS ONE':
                    title = 'PLOS ONE'
                if norm(title) in seen or not norm(title):
                    continue
                seen.add(norm(title))
                ids.add(sid)
                if issn:
                    issns.add(issn)
                field, sub, topic = classify(title, s['topics'])
                if title == 'PLOS ONE':
                    field, sub, topic = 'Multidisciplinary', '', ''
                publisher = clean(s['host_organization_name'])
                if kind == 'conference' and re.search(r'\b(EMNLP|NAACL|EACL|European Chapter of the Association for Computational Linguistics)\b', title):
                    layout = 'acl'
                elif kind == 'conference' and title.startswith(('CHI Conference', 'International World Wide Web Conference')):
                    layout = 'acm'
                elif title.startswith('IEEE ') or publisher == 'Institute of Electrical and Electronics Engineers':
                    layout = 'ieee'
                elif kind == 'conference' and re.search(r'\bACM\b', title):
                    layout = 'acm'
                elif kind == 'journal' and publisher == 'Elsevier BV':
                    layout = 'elsevier'
                else:
                    layout = 'article'
                if kind == 'conference' and (title.startswith('IEEE/CVF') or '(WACV)' in title):
                    layout = 'article'
                if norm(abbrev) == norm(title) or len(abbrev) > 60 or re.search(r'[<>{}\\]', abbrev):
                    abbrev = ''
                if kind == 'conference' and len(abbrev) <= 9 and abbrev and '(' not in title:
                    title += ' (' + abbrev + ')'
                result.append(dict(id=sid, name=title, kind=kind, field=field, subfield=sub, topic=topic,
                                   layout=layout, keywords=clean(abbrev + ' ' + (issn or ''))))
            if len(records) < 100:
                break
    result.sort(key=lambda v: v['name'].casefold())
    print(collections.Counter(v['kind'] for v in result), len(set(v['field'] for v in result)), 'fields')
    print(collections.Counter(v['layout'] for v in result))
    lines = [json.dumps(v, ensure_ascii=False, separators=(',', ':')) for v in result]
    (ROOT / 'venue-index.json').write_text('[\n' + ',\n'.join(lines) + '\n]\n', encoding='utf8')


if __name__ == '__main__':
    build(Path(sys.argv[1]))
