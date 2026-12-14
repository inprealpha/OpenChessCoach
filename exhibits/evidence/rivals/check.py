"""Re-run every scripted comparison on the bundled position bank."""
import json

import scope
import simulate
from positions import ROOT, twin


def main():
    record = json.loads((ROOT / 'results.json').read_text())
    twin(True)
    twin(False)
    assert len(simulate.TEST) == 96
    for method in ('trace', 'benchmark', 'crosscheck', 'claim', 'shift', 'display', 'delayed', 'scope'):
        fn = {'claim': 'misleading', 'display': 'displays'}.get(method, method)
        result = scope.evaluate() if method == 'scope' else getattr(simulate, fn)()
        expected = record['scope'] if method == 'scope' else record['simulation'][method]
        assert json.loads(json.dumps(result)) == expected, method
        print(method, 'matches the original record', flush=True)


if __name__ == '__main__':
    main()
