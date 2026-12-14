"""Compare the native interpreter with the emitted ES module (Node.js 22+)."""
import json
import math
from pathlib import Path
import subprocess
from unittest.mock import patch
from skyforge.core import SkyForgeApp, run_file, run_source

with patch.object(SkyForgeApp, "запустить", autospec=True) as start:
    runtime = run_file("app.skf", wait_servers=False)
    app = start.call_args.args[0]
    assert app.static_dirs == [("/play", "dist")]
    replies = {path:runtime.call_function(fn,[{}]) for _,path,_,_,fn in app.routes}
    assert replies["/api/stasya"]["версия"] == 2
    assert "/play/index.html" in str(replies["/"])

# Use a sequence shorter than the first randomized blink.
source = """
подключить "stasya.skf"
пусть с = Стася()
пусть m = [0,0,0,0,0,0,0]
пусть список_кадров = []
для i от 0 до 180 {
    если i < 30 {
        с.гладить("right", 902, 8, 1, истина, i == 0)
        прядь(m,0,6,-3,2,7,66,1,истина,10,1)
    }
    если i == 35 { с.угостить() }
    если i == 120 { с.свет(истина) }
    распрямить(m,0,0.016,10)
    пусть p = с.кадр(0.016,871,320)
    список_кадров.добавить(json_создать([с.mood,с.сон,с.темнота,m,p]))
}
"""
interp=run_source(source,filename="verify.skf")
native=[json.loads(line) for line in interp.globals.get("список_кадров")]
browser=json.loads(subprocess.check_output(["node","--input-type=module","-e","""
import {Стася,прядь,распрямить} from './dist/simulation.js'
let с=new Стася(),m=[0,0,0,0,0,0,0],out=[]
for(let i=0;i<180;i++){
  if(i<30){
    с.гладить("right",902,8,1,true,i===0)
    прядь(m,0,6,-3,2,7,66,1,true,10,1)
  }
  if(i===35)с.угостить()
  if(i===120)с.свет(true)
  распрямить(m,0,.016,10)
  const p=с.кадр(.016,871,320)
  out.push([с.mood,с.сон,с.темнота,[...m],{...p}])
}
console.log(JSON.stringify(out))
"""]))
def compare(a,b):
    if isinstance(a,list):
        assert len(a)==len(b)
        for x,y in zip(a,b):compare(x,y)
    elif isinstance(a,dict):
        assert a.keys()==b.keys()
        for k in a:compare(a[k],b[k])
    else:assert math.isclose(a,b,abs_tol=1e-8), (a,b)
compare(native,browser)
print("SkyForge / ES module: 180 frames OK. Local web handlers OK.")
