"""Optional mirror of the pinned tokenizer package for a reproducibility run."""
import urllib.request,tarfile,json,hashlib,base64,io,pathlib
j=json.load(urllib.request.urlopen('https://registry.npmjs.org/tiktoken/1.0.22',timeout=10))
data=urllib.request.urlopen(j['dist']['tarball'],timeout=45).read()
assert 'sha512-'+base64.b64encode(hashlib.sha512(data).digest()).decode()==j['dist']['integrity']
a=tarfile.open(fileobj=io.BytesIO(data))
j=json.load(a.extractfile('package/encoders/o200k_base.json'))
ranks=j['bpe_ranks'].split()[2:]
out=''.join(f'{w} {i}\n' for i,w in enumerate(ranks)).encode()
print(len(ranks),len(out),hashlib.sha256(out).hexdigest())
assert hashlib.sha256(out).hexdigest()=='446a9538cb6c348e3516120d7c08b09f57c36495e2acfffe59a5bf8b0cfb1a2d'
p=pathlib.Path('bpe')
p.mkdir(exist_ok=True)
url='https://openaipublic.blob.core.windows.net/encodings/o200k_base.tiktoken'
(p / hashlib.sha1(url.encode()).hexdigest()).write_bytes(out)
