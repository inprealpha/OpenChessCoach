# what a listening program hears in each recording
import sys,json,glob,os
from faster_whisper import WhisperModel
m=WhisperModel('small.en',compute_type='int8'); out=sys.argv[1]; r={}
for f in sorted(glob.glob(sys.argv[2])):
    seg,i=m.transcribe(f,beam_size=5); r[os.path.basename(f)]=[round(i.duration,1),' '.join(s.text.strip() for s in seg)]
json.dump(r,open(out,'w'),indent=1)
