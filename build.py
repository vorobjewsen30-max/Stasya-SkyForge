"""Emit ES modules from the subset of SkyForge 1.1.2.5 used by the simulator."""
from pathlib import Path
import json
from skyforge.core import Lexer, Parser

ROOT = Path(__file__).resolve().parent
MATH = dict(мин="Math.min", макс="Math.max", абс="Math.abs", степень="Math.pow",
            корень="Math.sqrt", синус="Math.sin", косинус="Math.cos",
            потолок="Math.ceil", е="Math.E", пи="Math.PI")
OP = {"и":"&&","или":"||","не":"!","==":"===","!=":"!=="}

def expr(x):
    kind = type(x).__name__
    if kind in {"Number","String","Bool"}:
        return json.dumps(x.value, ensure_ascii=False)
    if kind == "Var": return MATH.get(x.name, x.name)
    if kind == "This": return "this"
    if kind == "NullLit": return "null"
    if kind == "Attribute": return expr(x.obj)+"."+x.name
    if kind == "Subscript": return expr(x.obj)+"["+expr(x.index)+"]"
    if kind == "ListLit": return "["+", ".join(map(expr,x.items))+"]"
    if kind == "DictLit": return "{"+", ".join(expr(k)+":"+expr(v) for k,v in x.pairs)+"}"
    if kind == "Call" and not x.kwargs:
        return expr(x.callee)+"("+", ".join(map(expr,x.args))+")"
    if kind == "Unary": return "("+OP.get(x.op,x.op)+expr(x.expr)+")"
    if kind == "Binary":
        return "("+expr(x.left)+" "+OP.get(x.op,x.op)+" "+expr(x.right)+")"
    raise ValueError(f"Unsupported SkyForge expression {x!r}")

def block(body,depth=0,methods=False):
    lines=[]
    pad="  "*depth
    def line(s): lines.append(pad+s)
    def inner(items,cls=False): lines.append(block(items,depth+1,cls))
    for node in body:
        kind=type(node).__name__
        if kind=="ClassDef" and not node.parent and not node.decorators:
            line("export class "+node.name+" {")
            inner(node.body, True)
            line("}")
        elif kind=="FunctionDef" and not node.decorators and not node.is_async:
            if any(default is not None for _,default,_ in node.params):
                raise ValueError("Unexpected parameter default")
            name="constructor" if methods and node.name=="инициализация" else node.name
            line(("" if methods else "export function ")+name+"("+", ".join(p[0] for p in node.params)+") {")
            inner(node.body)
            line("}")
        elif kind=="If":
            line("if ("+expr(node.cond)+") {")
            inner(node.then)
            if node.else_:
                line("} else {")
                inner(node.else_)
            line("}")
        elif kind=="For" and node.step is None:
            v=node.var
            line(f"for (let {v}={expr(node.start)}; {v}<{expr(node.end)}; ++{v}) {{")
            inner(node.body)
            line("}")
        elif kind=="Assign":
            line(("let " if node.is_decl else "")+node.name+" = "+expr(node.expr)+";")
        elif kind=="IndexAssign":
            line(expr(node.obj)+"["+expr(node.index)+"] = "+expr(node.expr)+";")
        elif kind=="AttrAssign":
            line(expr(node.obj)+"."+node.name+" = "+expr(node.expr)+";")
        elif kind=="Return": line("return "+expr(node.expr)+";")
        elif kind=="ExprStmt": line(expr(node.expr)+";")
        else: raise ValueError(f"Unsupported SkyForge statement {node!r}")
    return "\n".join(lines)

if __name__=="__main__":
    code=(ROOT/"stasya.skf").read_text(encoding="utf-8")
    tree=Parser(Lexer(code).tokenize()).parse()
    source=("// Generated from stasya.skf using skyforge.core. Edit the .skf file.\n"
            "const случайное_целое = (a,b) => a+Math.floor(Math.random()*(b-a+1));\n"
            +block(tree.body)+"\n")
    (ROOT/"dist/simulation.js").write_text(source, encoding="utf-8")
    print("SkyForge -> dist/simulation.js")
    from zipfile import ZipFile, ZIP_DEFLATED
    archive = ROOT/"dist/Stasya-SkyForge.zip"
    entries = [ROOT / f for f in ("app.skf","stasya.skf","tests.skf","build.py","verify.py","requirements.txt","README.md")]
    entries.extend(sorted(p for p in (ROOT/"dist").rglob("*") if p.is_file() and p.suffix != ".zip"))
    with ZipFile(archive,"w",compression=ZIP_DEFLATED) as z:
        for path in entries:
            z.write(path, "Stasya-SkyForge/" + path.relative_to(ROOT).as_posix())
