# Four made-up ideas through the real routes, on the throwaway Ideas stack:
# python3 seed.py <backend url> <session auth> <api key>. Prints their ids.
import json, sys, urllib.request as u
url, auth, key = sys.argv[1:]
def call(m, p, b=None, api=False):
    r = u.Request(url + p, method=m, data=json.dumps(b).encode() if b is not None else None,
                  headers={'Content-Type': 'application/json', **({'Authorization': key} if api else {'auth': auth})})
    return json.load(u.urlopen(r))
LONG = ('Look at how the greenhouse controller was built: the first soil sensor that drowned, the move from a timer to '
        'a moisture reading, and every time the pump ran all night.\nInclude the numbers for water used per week, '
        'and what the neighbours said about the noise.')
def idea(title, runs, mine=()):
    i = call('POST', '/ideas', {'text': title + '\nMade-up test idea.', 'status': 'todo'})['id']
    for t in mine:
        call('POST', f'/ideas/{i}/notes', {'text': t})
    for guidance, notes in runs:
        r = call('POST', f'/ideas/{i}/notes-request', {'guidance': guidance})['notesRequest']['id']
        call('POST', f'/public/v1/ideas/{i}/notes', {'requestId': r, 'notes': [
            {'text': t, 'kind': 'Number', 'sourceLabel': 'Garden log'} for t in notes]}, True)
    return i
PUMP = ['The pump ran for 9 hours on the first night.', 'Water use fell from 210 to 85 litres a week.', 'The first sensor lasted 4 days.']
print(json.dumps({
    'several': idea('The greenhouse that waters itself', [('', ['12 tomato plants, one tap.', 'The timer was the first version.']), ('Costs', ['The whole build cost 64 dollars.']), (LONG, PUMP)], ['Show the photo of the drowned sensor.']),
    'plain': idea('One run, no guidance', [('', PUMP)]),
    'long': idea('One run, long guidance', [(LONG, PUMP)]),
    'mine': idea('Only my own notes', [], ['Mine alone.']),
}))
