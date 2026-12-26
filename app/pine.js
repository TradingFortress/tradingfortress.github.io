/* TradingFortress — Pine Script yorumlayıcısı (alt küme). Worker içinde çalışır. */
var PINE=(function(){
'use strict';
const NA=NaN;
const isNa=v=>v==null||(typeof v==='number'&&isNaN(v));
const num=v=>v==null?NaN:typeof v==='boolean'?(v?1:0):typeof v==='number'?v:NaN;
const truthy=v=>v===true||(typeof v==='number'&&!isNaN(v)&&v!==0);
class PErr extends Error{constructor(m,line){super(line?m+' (satır '+line+')':m)}}

// ---------------- ön işleme ----------------
function stripComments(src){let o='',q=null;for(let i=0;i<src.length;i++){const ch=src[i];
 if(q){o+=ch;if(ch==='\\'){o+=src[++i]||'';continue}if(ch===q)q=null;continue}
 if(ch==='"'||ch==="'"){q=ch;o+=ch;continue}
 if(ch==='/'&&src[i+1]==='/'){while(i<src.length&&src[i]!=='\n')i++;o+='\n';continue}
 o+=ch}return o}
function indentOf(s){let n=0;for(const ch of s){if(ch===' ')n++;else if(ch==='\t')n+=4;else break}return n}
function depthDelta(s){let d=0,q=null;for(let i=0;i<s.length;i++){const ch=s[i];if(q){if(ch==='\\'){i++;continue}if(ch===q)q=null;continue}if(ch==='"'||ch==="'"){q=ch;continue}if('([{'.includes(ch))d++;else if(')]}'.includes(ch))d--}return d}
const CONT_END=/(\b(and|or|not)|[+\-*/%,?:=<>]|\(|\[)\s*$/;
const CONT_START=/^\s*(and\b|or\b|\?|:(?!=)|\.|\+|\*|\/|\)|\])/;
function logicalLines(src){
 const raw=stripComments(src.replace(/\r/g,'')).split('\n');const out=[];let cur=null,depth=0;
 for(let ln=0;ln<raw.length;ln++){const r=raw[ln];if(!r.trim()){continue}
  const ind=indentOf(r),t=r.trim();
  if(cur&&(depth>0||(CONT_END.test(cur.text)&&!/=>\s*$/.test(cur.text))||CONT_START.test(t)||(ind>cur.ind&&ind%4!==0))){cur.text+=' '+t;depth+=depthDelta(t);continue}
  if(cur)out.push(cur);cur={ind,text:t,line:ln+1};depth=depthDelta(t)}
 if(cur)out.push(cur);return out}

// ---------------- sözcük çözümleme ----------------
const OPS=['==','!=','<=','>=',':=','+=','-=','*=','/=','%=','=>','+','-','*','/','%','<','>','=','?',':',',','(',')','[',']','.'];
function lex(s,line){const T=[];let i=0;while(i<s.length){const ch=s[i];
 if(ch===' '||ch==='\t'){i++;continue}
 if(ch==='"'||ch==="'"){let j=i+1,v='';while(j<s.length&&s[j]!==ch){if(s[j]==='\\'){const n=s[j+1];v+=n==='n'?'\n':n==='t'?'\t':n;j+=2;continue}v+=s[j++]}T.push({t:'str',v});i=j+1;continue}
 if(ch==='#'&&/[0-9a-fA-F]/.test(s[i+1]||'')){let j=i+1;while(j<s.length&&/[0-9a-fA-F]/.test(s[j]))j++;T.push({t:'col',v:s.slice(i,j)});i=j;continue}
 if(/[0-9]/.test(ch)||(ch==='.'&&/[0-9]/.test(s[i+1]||''))){const m=s.slice(i).match(/^(?:\d+\.\d*|\.\d+|\d+)(?:[eE][+-]?\d+)?/);T.push({t:'num',v:parseFloat(m[0])});i+=m[0].length;continue}
 if(/[A-Za-z_]/.test(ch)){let j=i;while(j<s.length&&/[A-Za-z0-9_]/.test(s[j]))j++;T.push({t:'id',v:s.slice(i,j)});i=j;continue}
 const op=OPS.find(o=>s.startsWith(o,i));if(op){T.push({t:'op',v:op});i+=op.length;continue}
 throw new PErr('Anlaşılamayan karakter: "'+ch+'"',line)}
 return T}

// ---------------- ayrıştırma ----------------
let NID=0;
const TYPES=new Set(['float','int','bool','string','color','line','label','box','table','linefill','polyline','series','simple','const','input','matrix','map','chart.point']);
class Parser{
 constructor(lines){this.L=lines;this.p=0}
 parseBlock(ind){const body=[];while(this.p<this.L.length){const ln=this.L[this.p];if(ln.ind<ind)break;if(ln.ind>ind)throw new PErr('Beklenmeyen girinti',ln.line);body.push(this.parseStmt(ln));}return body}
 childBlock(parent){const ln=this.L[this.p];if(!ln||ln.ind<=parent.ind)throw new PErr('Blok boş',parent.line);return this.parseBlock(ln.ind)}
 parseStmt(ln){this.p++;const T=lex(ln.text,ln.line);const E=new ExprP(T,ln.line,this,ln);
  const first=T[0];
  if(first.t==='id'&&first.v==='import'){let al=null;for(let k=1;k<T.length;k++)if(T[k].t==='id'&&T[k].v==='as'&&T[k+1]){al=T[k+1].v;break}
   const segs=T.slice(1).filter(t=>t.t==='id'&&t.v!=='as').map(t=>t.v);if(!al){const nm=segs.filter(x=>!/^\d+$/.test(x));al=nm[nm.length-1]}
   const ai=T.findIndex((t,k)=>k>0&&t.t==='id'&&t.v==='as');const path=T.slice(1,ai>0?ai:T.length).map(t=>t.v).join('');return{k:'import',alias:al,path,line:ln.line}}
  if(first.t==='id'&&(first.v==='type'||first.v==='export'&&T[1]&&T[1].v==='type'))throw new PErr('"'+first.v+'" desteklenmiyor',ln.line);
  if(first.t==='id'&&T[1]&&T[1].v==='.'){let j=1;while(T[j]&&T[j].v==='.'&&T[j+1]&&T[j+1].t==='id')j+=2;if(j>1&&T[j]&&[':=','=','+=','-='].includes(T[j].v)){E.i=j+1;const rhs=E.expr();E.end();return{k:'fieldset',e:rhs,line:ln.line}}}
  if(first.t==='id'&&first.v==='if'){E.i=1;return this.ifTail(E,ln)}
  if(first.t==='id'&&first.v==='for'){E.i=1;return this.forStmt(E,ln)}
  if(first.t==='id'&&first.v==='while'){E.i=1;const cond=E.expr();return{k:'while',cond,body:this.childBlock(ln),line:ln.line}}
  if(first.t==='id'&&first.v==='switch'){E.i=0;const x=E.blockExpr();return{k:'expr',e:x,line:ln.line}}
  if(first.t==='id'&&(first.v==='break'||first.v==='continue'))return{k:first.v,line:ln.line};
  // fonksiyon tanımı
  let fi=0;if(T[0]&&T[0].t==='id'&&(T[0].v==='method'||T[0].v==='export'))fi=1;
  if(T[fi]&&T[fi].t==='id'&&T[fi+1]&&T[fi+1].v==='('){let d=0,j=fi+1;for(;j<T.length;j++){if(T[j].v==='(')d++;else if(T[j].v===')'){d--;if(!d)break}}
   if(T[j+1]&&T[j+1].v==='=>'){const params=[];let k=fi+2;while(k<j){const ps=[];while(k<j&&T[k].v!==',')ps.push(T[k++]);k++;
     const eq=ps.findIndex(x=>x.v==='=');const nameT=eq>=0?ps[eq-1]:ps[ps.length-1];let def=null;if(eq>=0){const pe=new ExprP(ps.slice(eq+1),ln.line,this,ln);def=pe.expr()}params.push({name:nameT.v,def})}
    const rest=T.slice(j+2);let body;if(rest.length){const pe=new ExprP(rest,ln.line,this,ln);body=[{k:'expr',e:pe.expr(),line:ln.line}];pe.end()}else body=this.childBlock(ln);
    return{k:'fn',name:T[fi].v,params,body,line:ln.line}}}
  // tanım / atama
  let i=0,isVar=false;if(T[0].t==='id'&&(T[0].v==='var'||T[0].v==='varip')){isVar=true;i=1}
  // tür atla
  while(T[i]&&T[i].t==='id'&&T[i+1]&&T[i+1].v==='['&&T[i+2]&&T[i+2].v===']'&&T[i+3]&&T[i+3].t==='id')i+=3;
  while(T[i]&&T[i].t==='id'&&T[i+1]&&(T[i+1].t==='id'||T[i+1].v==='<'||(T[i+1].v==='.'&&T[i+3]&&T[i+3].t==='id'))){
   if(T[i+1].v==='<'){let j=i+1;while(T[j]&&T[j].v!=='>')j++;if(T[j+1]&&T[j+1].t==='id'){i=j+1;continue}break}
   if(T[i+1].v==='.'){i+=2;continue}
   if(TYPES.has(T[i].v)||/^[A-Z]|array|matrix|map/.test(T[i].v)){i++;continue}break}
  if(T[i]&&T[i].t==='id'&&T[i+1]&&['=',':=','+=','-=','*=','/=','%='].includes(T[i+1].v)){
   const op=T[i+1].v;E.i=i+2;const rhs=E.blockExpr();E.end();return{k:op==='='?'decl':'assign',op,name:T[i].v,isVar,e:rhs,line:ln.line}}
  if(T[i]&&T[i].v==='['){let j=i+1;const names=[];while(T[j]&&T[j].v!==']'){if(T[j].t==='id')names.push(T[j].v);j++}
   if(T[j+1]&&(T[j+1].v==='='||T[j+1].v===':=')){E.i=j+2;const rhs=E.blockExpr();E.end();return{k:'tuple',names,isVar,op:T[j+1].v,e:rhs,line:ln.line}}}
  E.i=0;const x=E.blockExpr();E.end();return{k:'expr',e:x,line:ln.line}}
 ifTail(E,ln){const cond=E.expr();E.end();const body=this.childBlock(ln);let els=null;const nx=this.L[this.p];
  if(nx&&nx.ind===ln.ind&&/^else\b/.test(nx.text)){this.p++;const T=lex(nx.text,nx.line);if(T[1]&&T[1].v==='if'){const E2=new ExprP(T,nx.line,this,nx);E2.i=2;els=[this.ifTail(E2,nx)]}else els=this.childBlock(nx)}
  return{k:'if',cond,body,els,line:ln.line}}
 forStmt(E,ln){const T=E.T;if(T[2]&&T[2].v==='in'||T[1].v==='['){let names=[];let j=1;if(T[1].v==='['){j=2;while(T[j].v!==']'){if(T[j].t==='id')names.push(T[j].v);j++}j++}else{names=[T[1].v];j=2}
   E.i=j+1;const arr=E.expr();E.end();return{k:'forin',names,arr,body:this.childBlock(ln),line:ln.line}}
  const name=T[1].v;if(!T[2]||T[2].v!=='=')throw new PErr('for sözdizimi',ln.line);E.i=3;const from=E.expr();if(!E.isId('to'))throw new PErr('for ... to bekleniyordu',ln.line);E.i++;const to=E.expr();let by=null;if(E.isId('by')){E.i++;by=E.expr()}E.end();
  return{k:'for',name,from,to,by,body:this.childBlock(ln),line:ln.line}}
}
class ExprP{
 constructor(T,line,P,ln){this.T=T;this.i=0;this.line=line;this.P=P;this.ln=ln}
 pk(){return this.T[this.i]}isOp(v){const t=this.T[this.i];return t&&t.t==='op'&&t.v===v}isId(v){const t=this.T[this.i];return t&&t.t==='id'&&t.v===v}
 eat(v){if(!this.isOp(v))throw new PErr('"'+v+'" bekleniyordu',this.line);this.i++}
 end(){if(this.i<this.T.length)throw new PErr('Fazla ifade: "'+this.T[this.i].v+'"',this.line)}
 blockExpr(){if(this.isId('if')){this.i++;const n=this.P.ifTail(this,this.ln);return{k:'ifx',n,id:++NID}}
  if(this.isId('switch'))return this.switchExpr();return this.expr()}
 switchExpr(){this.i++;let subj=null;if(this.i<this.T.length)subj=this.expr();const ln=this.ln,P=this.P;const nx=P.L[P.p];if(!nx||nx.ind<=ln.ind)throw new PErr('switch bloğu boş',ln.line);const ind=nx.ind,cases=[];
  while(P.p<P.L.length&&P.L[P.p].ind===ind){const cl=P.L[P.p++];const T=lex(cl.text,cl.line);let k=0,d=0;for(;k<T.length;k++){if('([{'.includes(T[k].v))d++;else if(')]}'.includes(T[k].v))d--;else if(T[k].v==='=>'&&!d)break}
   const ce=k?new ExprP(T.slice(0,k),cl.line,P,cl).expr():null;const rest=T.slice(k+1);let body;if(rest.length){const pe=new ExprP(rest,cl.line,P,cl);body=[{k:'expr',e:pe.blockExpr(),line:cl.line}]}else body=P.childBlock(cl);cases.push({c:ce,body})}
  return{k:'switch',subj,cases,id:++NID}}
 expr(){return this.tern()}
 tern(){const c=this.or();if(this.isOp('?')){this.i++;const a=this.tern();this.eat(':');const b=this.tern();return{k:'tern',c,a,b}}return c}
 or(){let a=this.and();while(this.isId('or')){this.i++;a={k:'bin',op:'or',a,b:this.and()}}return a}
 and(){let a=this.eq();while(this.isId('and')){this.i++;a={k:'bin',op:'and',a,b:this.eq()}}return a}
 eq(){let a=this.cmp();while(this.isOp('==')||this.isOp('!=')){const op=this.T[this.i++].v;a={k:'bin',op,a,b:this.cmp()}}return a}
 cmp(){let a=this.add();while(this.isOp('<')||this.isOp('>')||this.isOp('<=')||this.isOp('>=')){const op=this.T[this.i++].v;a={k:'bin',op,a,b:this.add()}}return a}
 add(){let a=this.mul();while(this.isOp('+')||this.isOp('-')){const op=this.T[this.i++].v;a={k:'bin',op,a,b:this.mul()}}return a}
 mul(){let a=this.un();while(this.isOp('*')||this.isOp('/')||this.isOp('%')){const op=this.T[this.i++].v;a={k:'bin',op,a,b:this.un()}}return a}
 un(){if(this.isId('not')){this.i++;return{k:'not',a:this.un()}}if(this.isOp('-')){this.i++;return{k:'neg',a:this.un()}}if(this.isOp('+')){this.i++;return this.un()}return this.post()}
 post(){let a=this.prim();for(;;){
  if(this.isOp('.')){this.i++;const t=this.T[this.i++];if(!t||t.t!=='id')throw new PErr('Üye adı bekleniyordu',this.line);a=a.k==='name'?{k:'name',v:a.v+'.'+t.v}:{k:'mem',o:a,v:t.v};
   if(this.isOp('<')&&this.T[this.i+1]&&this.T[this.i+1].t==='id'){let j=this.i+1;while(this.T[j]&&(this.T[j].t==='id'||this.T[j].v==='.'||this.T[j].v===','))j++;if(this.T[j]&&this.T[j].v==='>'&&this.T[j+1]&&this.T[j+1].v==='(')this.i=j+1}continue}
  if(this.isOp('(')){this.i++;const args=[],named={};while(!this.isOp(')')){if(this.pk()&&this.pk().t==='id'&&this.T[this.i+1]&&this.T[this.i+1].v==='='){const nm=this.T[this.i].v;this.i+=2;named[nm]=this.expr()}else args.push(this.expr());if(this.isOp(','))this.i++;else if(!this.isOp(')'))throw new PErr('"," veya ")" bekleniyordu',this.line)}this.i++;a={k:'call',f:a,args,named,id:++NID,line:this.line};continue}
  if(this.isOp('[')){this.i++;const ix=this.expr();this.eat(']');a={k:'idx',a,ix,id:++NID};continue}
  return a}}
 prim(){const t=this.T[this.i++];if(!t)throw new PErr('İfade eksik',this.line);
  if(t.t==='num')return{k:'lit',v:t.v};if(t.t==='str')return{k:'lit',v:t.v};if(t.t==='col')return{k:'lit',v:hexCol(t.v)};
  if(t.t==='id'){if(t.v==='true')return{k:'lit',v:true};if(t.v==='false')return{k:'lit',v:false};if(t.v==='na'&&!this.isOp('('))return{k:'lit',v:NA};return{k:'name',v:t.v}}
  if(t.v==='('){const e=this.expr();this.eat(')');return e}
  if(t.v==='['){const items=[];while(!this.isOp(']')){items.push(this.expr());if(this.isOp(','))this.i++}this.i++;return{k:'tup',items}}
  throw new PErr('Beklenmeyen: "'+t.v+'"',this.line)}
}
function hexCol(h){h=h.slice(1);if(h.length===8){const a=parseInt(h.slice(6),16)/255;return'rgba('+parseInt(h.slice(0,2),16)+','+parseInt(h.slice(2,4),16)+','+parseInt(h.slice(4,6),16)+','+(+a.toFixed(3))+')'}return'#'+h}

// ---------------- renkler ----------------
const COL={aqua:'#00bcd4',black:'#363a45',blue:'#2962ff',fuchsia:'#e040fb',gray:'#787b86',green:'#4caf50',lime:'#00e676',maroon:'#880e4f',navy:'#311b92',olive:'#808000',orange:'#ff9800',purple:'#9c27b0',red:'#f23645',silver:'#b2b5be',teal:'#089981',white:'#ffffff',yellow:'#ffeb3b'};
function rgbOf(c){if(typeof c!=='string')return null;let m=c.match(/^#([0-9a-f]{6})/i);if(m)return[parseInt(m[1].slice(0,2),16),parseInt(m[1].slice(2,4),16),parseInt(m[1].slice(4,6),16),1];m=c.match(/rgba?\(([^)]+)\)/);if(m){const p=m[1].split(',').map(Number);return[p[0],p[1],p[2],p[3]==null?1:p[3]]}return null}
function colNew(c,tr){const r=rgbOf(c);if(!r)return c;const a=isNa(tr)?r[3]:Math.max(0,Math.min(1,1-num(tr)/100));return'rgba('+r[0]+','+r[1]+','+r[2]+','+(+a.toFixed(3))+')'}

// ---------------- ta durum yardımcıları ----------------
function push(st,k,v){(st[k]||(st[k]=[])).push(v);return st[k]}
const last=(a,n=0)=>a&&a.length>n?a[a.length-1-n]:NaN;
function win(a,n){if(!a||a.length<n)return null;const w=a.slice(a.length-n);for(const v of w)if(isNa(v))return null;return w}
const TA={};
TA.sma=(st,src,n)=>{n=Math.max(1,Math.round(num(n)));const a=push(st,'s',num(src));const w=win(a,n);return w?w.reduce((x,y)=>x+y,0)/n:NaN};
TA.ema=(st,src,n,alpha)=>{n=Math.max(1,Math.round(num(n)));const v=num(src),al=alpha||2/(n+1);
 if(isNa(st.e)){if(isNa(v))return NaN;st.b=(st.b||[]);st.b.push(v);if(st.b.length>n)st.b.shift();if(st.b.length===n){st.e=st.b.reduce((x,y)=>x+y,0)/n;return st.e}return NaN}
 if(!isNa(v))st.e=al*v+(1-al)*st.e;return st.e};
TA.rma=(st,src,n)=>TA.ema(st,src,n,1/Math.max(1,num(n)));
TA.wma=(st,src,n)=>{n=Math.max(1,Math.round(num(n)));const a=push(st,'s',num(src)),w=win(a,n);if(!w)return NaN;let s=0;for(let j=0;j<n;j++)s+=w[j]*(j+1);return s/(n*(n+1)/2)};
TA.vwma=(st,src,n,vol)=>{n=Math.max(1,Math.round(num(n)));const a=push(st,'s',num(src)*vol),b=push(st,'v',vol);const w=win(a,n),u=win(b,n);if(!w||!u)return NaN;const sv=u.reduce((x,y)=>x+y,0);return sv?w.reduce((x,y)=>x+y,0)/sv:NaN};
TA.hma=(st,src,n)=>{n=Math.round(num(n));const a=TA.wma(st.a||(st.a={}),src,Math.max(1,Math.floor(n/2))),b=TA.wma(st.b||(st.b={}),src,n);return TA.wma(st.c||(st.c={}),2*a-b,Math.max(1,Math.round(Math.sqrt(n))))};
TA.stdev=(st,src,n,biased=true)=>{n=Math.max(1,Math.round(num(n)));const a=push(st,'s',num(src)),w=win(a,n);if(!w)return NaN;const m=w.reduce((x,y)=>x+y,0)/n;let s=0;for(const v of w)s+=(v-m)**2;return Math.sqrt(s/(biased!==false?n:Math.max(1,n-1)))};
TA.variance=(st,src,n)=>{const d=TA.stdev(st,src,n);return d*d};
TA.dev=(st,src,n)=>{n=Math.max(1,Math.round(num(n)));const a=push(st,'s',num(src)),w=win(a,n);if(!w)return NaN;const m=w.reduce((x,y)=>x+y,0)/n;return w.reduce((x,y)=>x+Math.abs(y-m),0)/n};
TA.highest=(st,src,n)=>{n=Math.max(1,Math.round(num(n)));const a=push(st,'s',num(src));if(a.length<n)return NaN;let m=-Infinity;for(let j=a.length-n;j<a.length;j++)if(!isNa(a[j])&&a[j]>m)m=a[j];return m===-Infinity?NaN:m};
TA.lowest=(st,src,n)=>{n=Math.max(1,Math.round(num(n)));const a=push(st,'s',num(src));if(a.length<n)return NaN;let m=Infinity;for(let j=a.length-n;j<a.length;j++)if(!isNa(a[j])&&a[j]<m)m=a[j];return m===Infinity?NaN:m};
TA.highestbars=(st,src,n)=>{n=Math.max(1,Math.round(num(n)));const a=push(st,'s',num(src));if(a.length<n)return NaN;let m=-Infinity,k=0;for(let j=0;j<n;j++){const v=a[a.length-1-j];if(v>m){m=v;k=-j}}return k};
TA.lowestbars=(st,src,n)=>{n=Math.max(1,Math.round(num(n)));const a=push(st,'s',num(src));if(a.length<n)return NaN;let m=Infinity,k=0;for(let j=0;j<n;j++){const v=a[a.length-1-j];if(v<m){m=v;k=-j}}return k};
TA.change=(st,src,n=1)=>{n=Math.round(num(n));const a=push(st,'s',typeof src==='boolean'?src:num(src));if(a.length<=n)return NaN;const x=a[a.length-1],y=a[a.length-1-n];if(typeof x==='boolean')return x!==y;return x-y};
TA.mom=TA.change;
TA.roc=(st,src,n)=>{n=Math.round(num(n));const a=push(st,'s',num(src));if(a.length<=n)return NaN;const y=a[a.length-1-n];return y?100*(a[a.length-1]-y)/y:NaN};
TA.crossover=(st,x,y)=>{const a=push(st,'a',num(x)),b=push(st,'b',num(y));if(a.length<2)return false;return a[a.length-1]>b[b.length-1]&&a[a.length-2]<=b[b.length-2]};
TA.crossunder=(st,x,y)=>{const a=push(st,'a',num(x)),b=push(st,'b',num(y));if(a.length<2)return false;return a[a.length-1]<b[b.length-1]&&a[a.length-2]>=b[b.length-2]};
TA.cross=(st,x,y)=>{const a=push(st,'a',num(x)),b=push(st,'b',num(y));if(a.length<2)return false;const p=a[a.length-2]-b[b.length-2],q=a[a.length-1]-b[b.length-1];return(p<=0&&q>0)||(p>=0&&q<0)};
TA.cum=(st,src)=>{const v=num(src);if(!isNa(v))st.c=(st.c||0)+v;return st.c==null?NaN:st.c};
TA.rsi=(st,src,n)=>{const v=num(src),p=st.p;st.p=v;if(isNa(p)||p===undefined){TA.rma(st.u||(st.u={}),NaN,n);TA.rma(st.d||(st.d={}),NaN,n);return NaN}
 const u=TA.rma(st.u||(st.u={}),Math.max(v-p,0),n),d=TA.rma(st.d||(st.d={}),Math.max(p-v,0),n);if(isNa(u)||isNa(d))return NaN;return d===0?100:u===0?0:100-100/(1+u/d)};
TA.atr=(st,n,ctx)=>TA.rma(st,ctx.tr(),n);
TA.macd=(st,src,f,s,g)=>{const a=TA.ema(st.a||(st.a={}),src,f),b=TA.ema(st.b||(st.b={}),src,s),m=a-b,sg=TA.ema(st.c||(st.c={}),isNa(m)?NaN:m,g);return[m,sg,m-sg]};
TA.bb=(st,src,n,k)=>{const m=TA.sma(st.a||(st.a={}),src,n),d=TA.stdev(st.b||(st.b={}),src,n);return[m,m+num(k)*d,m-num(k)*d]};
TA.bbw=(st,src,n,k)=>{const[m,u,l]=TA.bb(st,src,n,k);return m?(u-l)/m:NaN};
TA.kc=(st,src,n,k,useTR,ctx)=>{const m=TA.ema(st.a||(st.a={}),src,n),r=TA.ema(st.b||(st.b={}),useTR===false?ctx.cur('high')-ctx.cur('low'):ctx.tr(),n);return[m,m+num(k)*r,m-num(k)*r]};
TA.stoch=(st,src,hi,lo,n)=>{const h=TA.highest(st.h||(st.h={}),hi,n),l=TA.lowest(st.l||(st.l={}),lo,n);return h-l?100*(num(src)-l)/(h-l):NaN};
TA.cci=(st,src,n)=>{const m=TA.sma(st.a||(st.a={}),src,n),d=TA.dev(st.b||(st.b={}),src,n);return d?(num(src)-m)/(0.015*d):NaN};
TA.mfi=(st,src,n,ctx)=>{const v=num(src),p=st.p;st.p=v;const vol=ctx.cur('volume'),pos=push(st,'pos',isNa(p)?NaN:v>p?v*vol:0),neg=push(st,'neg',isNa(p)?NaN:v<p?v*vol:0);const a=win(pos,Math.round(n)),b=win(neg,Math.round(n));if(!a||!b)return NaN;const sp=a.reduce((x,y)=>x+y,0),sn=b.reduce((x,y)=>x+y,0);return sn===0?100:100-100/(1+sp/sn)};
TA.wpr=(st,n,ctx)=>{const h=TA.highest(st.h||(st.h={}),ctx.cur('high'),n),l=TA.lowest(st.l||(st.l={}),ctx.cur('low'),n);return h-l?-100*(h-ctx.cur('close'))/(h-l):NaN};
TA.linreg=(st,src,n,off=0)=>{n=Math.max(1,Math.round(num(n)));const a=push(st,'s',num(src)),w=win(a,n);if(!w)return NaN;let sx=0,sy=0,sxy=0,sxx=0;for(let j=0;j<n;j++){sx+=j;sy+=w[j];sxy+=j*w[j];sxx+=j*j}const sl=(n*sxy-sx*sy)/(n*sxx-sx*sx||1),ic=(sy-sl*sx)/n;return ic+sl*(n-1-num(off))};
TA.alma=(st,src,n,off=0.85,sig=6)=>{n=Math.max(1,Math.round(num(n)));const a=push(st,'s',num(src)),w=win(a,n);if(!w)return NaN;const m=off*(n-1),s=n/sig;let ws=0,v=0;for(let j=0;j<n;j++){const k=Math.exp(-((j-m)**2)/(2*s*s));ws+=k;v+=k*w[j]}return v/ws};
TA.swma=(st,src)=>{const a=push(st,'s',num(src)),w=win(a,4);return w?(w[0]+2*w[1]+2*w[2]+w[3])/6:NaN};
TA.median=(st,src,n)=>{n=Math.max(1,Math.round(num(n)));const a=push(st,'s',num(src)),w=win(a,n);if(!w)return NaN;const q=w.slice().sort((x,y)=>x-y);return n%2?q[(n-1)/2]:(q[n/2-1]+q[n/2])/2};
TA.rising=(st,src,n)=>{n=Math.round(num(n));const a=push(st,'s',num(src));if(a.length<=n)return false;for(let j=1;j<=n;j++)if(!(a[a.length-1]>a[a.length-1-j]))return false;return true};
TA.falling=(st,src,n)=>{n=Math.round(num(n));const a=push(st,'s',num(src));if(a.length<=n)return false;for(let j=1;j<=n;j++)if(!(a[a.length-1]<a[a.length-1-j]))return false;return true};
TA.barssince=(st,cond)=>{if(truthy(cond))st.n=0;else if(st.n!=null)st.n++;return st.n==null?NaN:st.n};
TA.valuewhen=(st,cond,src,occ=0)=>{st.l=st.l||[];if(truthy(cond))st.l.push(src);occ=Math.round(num(occ));return st.l.length>occ?st.l[st.l.length-1-occ]:NaN};
TA.pivothigh=(st,src,L,R)=>{L=Math.round(num(L));R=Math.round(num(R));const a=push(st,'s',num(src));const n=a.length,c=n-1-R;if(c-L<0)return NaN;const v=a[c];if(isNa(v))return NaN;for(let j=c-L;j<=c+R;j++){if(j===c)continue;if(j<c?a[j]>=v:a[j]>v)return NaN}return v};
TA.pivotlow=(st,src,L,R)=>{L=Math.round(num(L));R=Math.round(num(R));const a=push(st,'s',num(src));const n=a.length,c=n-1-R;if(c-L<0)return NaN;const v=a[c];if(isNa(v))return NaN;for(let j=c-L;j<=c+R;j++){if(j===c)continue;if(j<c?a[j]<=v:a[j]<v)return NaN}return v};
TA.supertrend=(st,f,n,ctx)=>{const atr=TA.rma(st.a||(st.a={}),ctx.tr(),n),hl=(ctx.cur('high')+ctx.cur('low'))/2,c=ctx.cur('close'),pc=st.pc;st.pc=c;if(isNa(atr))return[NaN,NaN];
 let up=hl-num(f)*atr,dn=hl+num(f)*atr;const pu=st.up,pd=st.dn;if(!isNa(pu)&&pu!==undefined&&pc>pu)up=Math.max(up,pu);if(!isNa(pd)&&pd!==undefined&&pc<pd)dn=Math.min(dn,pd);
 let dir;if(st.dir===undefined)dir=1;else if(st.prevSt===pd)dir=c>dn?-1:1;else dir=c<up?1:-1;st.up=up;st.dn=dn;st.dir=dir;const s=dir===-1?up:dn;st.prevSt=s;return[s,dir]};
TA.dmi=(st,dl,as,ctx)=>{const h=ctx.cur('high'),l=ctx.cur('low'),ph=st.ph,pl=st.pl;st.ph=h;st.pl=l;const um=isNa(ph)||ph===undefined?NaN:h-ph,dm=isNa(pl)||pl===undefined?NaN:pl-l;
 const p=isNa(um)?NaN:(um>dm&&um>0?um:0),m=isNa(dm)?NaN:(dm>um&&dm>0?dm:0),tr=TA.rma(st.t||(st.t={}),ctx.tr(),dl),P=100*TA.rma(st.p||(st.p={}),p,dl)/tr,M=100*TA.rma(st.m||(st.m={}),m,dl)/tr,s=P+M,adx=100*TA.rma(st.a||(st.a={}),s?Math.abs(P-M)/s:NaN,as);return[P,M,adx]};
TA.sar=(st,start,inc,max,ctx)=>{const h=ctx.cur('high'),l=ctx.cur('low');if(st.i===undefined){st.i=0;st.ph=h;st.pl=l;return NaN}
 if(st.i===1||st.up===undefined){st.up=h>=st.ph;st.sar=st.up?st.pl:st.ph;st.ep=st.up?h:l;st.af=num(start);st.i=2;st.ph=h;st.pl=l;return st.sar}
 let sar=st.sar+st.af*(st.ep-st.sar);if(st.up){sar=Math.min(sar,st.pl);if(l<sar){st.up=false;sar=st.ep;st.ep=l;st.af=num(start)}else if(h>st.ep){st.ep=h;st.af=Math.min(num(max),st.af+num(inc))}}
 else{sar=Math.max(sar,st.ph);if(h>sar){st.up=true;sar=st.ep;st.ep=h;st.af=num(start)}else if(l<st.ep){st.ep=l;st.af=Math.min(num(max),st.af+num(inc))}}
 st.sar=sar;st.ph=h;st.pl=l;return sar};
TA.vwap=(st,src,ctx)=>{const t=ctx.cur('time'),d=Math.floor(t/86400000);if(st.d!==d){st.d=d;st.pv=0;st.vv=0}const v=ctx.cur('volume');st.pv+=num(src)*v;st.vv+=v;return st.vv?st.pv/st.vv:NaN};
TA.fixnan=(st,src)=>{if(!isNa(src))st.v=src;return st.v===undefined?NaN:st.v};
TA.sum=(st,src,n)=>{n=Math.max(1,Math.round(num(n)));const a=push(st,'s',num(src)),w=win(a,n);return w?w.reduce((x,y)=>x+y,0):NaN};

// ---------------- parametre imzaları ----------------
const SIG={
 'plot':['series','title','color','linewidth','style','trackprice','histbase','offset','join','editable','show_last','display'],
 'plotshape':['series','title','style','location','color','offset','text','textcolor','editable','size'],
 'plotchar':['series','title','char','location','color','offset','text','textcolor','editable','size'],
 'plotarrow':['series','title','colorup','colordown'],
 'plotcandle':['open','high','low','close','title','color','wickcolor','editable','show_last','bordercolor'],
 'plotbar':['open','high','low','close','title','color'],
 'hline':['price','title','color','linestyle','linewidth'],
 'fill':['plot1','plot2','color','title','editable','fillgaps','display'],'bgcolor':['color','offset','editable','show_last','title'],
 'indicator':['title','shorttitle','overlay'],'study':['title','shorttitle','overlay'],'strategy':['title','shorttitle','overlay'],
 'input':['defval','title'],'input.int':['defval','title','minval','maxval','step'],'input.float':['defval','title','minval','maxval','step'],'input.bool':['defval','title'],
 'input.source':['defval','title'],'input.string':['defval','title','options'],'input.color':['defval','title'],'input.timeframe':['defval','title'],'input.symbol':['defval','title'],'input.price':['defval','title'],'input.session':['defval','title'],'input.text_area':['defval','title'],
 'label.new':['x','y','text','xloc','yloc','color','style','textcolor','size'],
 'strategy.entry':['id','direction','qty','limit','stop','oca_name','oca_type','comment'],
 'strategy.order':['id','direction','qty'],
 'color.new':['color','transp'],'color.rgb':['red','green','blue','transp'],'color.from_gradient':['value','bottom_value','top_value','bottom_color','top_color'],
 'request.security':['symbol','timeframe','expression'],
 'ta.sma':['source','length'],'ta.ema':['source','length'],'ta.rma':['source','length'],'ta.wma':['source','length'],'ta.vwma':['source','length'],'ta.hma':['source','length'],
 'ta.rsi':['source','length'],'ta.atr':['length'],'ta.stdev':['source','length','biased'],'ta.variance':['source','length'],'ta.dev':['source','length'],
 'ta.highest':['source','length'],'ta.lowest':['source','length'],'ta.change':['source','length'],'ta.mom':['source','length'],'ta.roc':['source','length'],
 'ta.macd':['source','fastlen','slowlen','siglen'],'ta.bb':['series','length','mult'],'ta.bbw':['series','length','mult'],'ta.kc':['series','length','mult','useTrueRange'],
 'ta.stoch':['source','high','low','length'],'ta.cci':['source','length'],'ta.mfi':['series','length'],'ta.wpr':['length'],'ta.linreg':['source','length','offset'],
 'ta.alma':['series','length','offset','sigma'],'ta.supertrend':['factor','atrPeriod'],'ta.dmi':['diLength','adxSmoothing'],'ta.sar':['start','inc','max'],
 'ta.pivothigh':['source','leftbars','rightbars'],'ta.pivotlow':['source','leftbars','rightbars'],'ta.valuewhen':['condition','source','occurrence'],
};
const ALIAS={sma:'ta.sma',ema:'ta.ema',rma:'ta.rma',wma:'ta.wma',vwma:'ta.vwma',hma:'ta.hma',rsi:'ta.rsi',atr:'ta.atr',stdev:'ta.stdev',variance:'ta.variance',dev:'ta.dev',highest:'ta.highest',lowest:'ta.lowest',highestbars:'ta.highestbars',lowestbars:'ta.lowestbars',change:'ta.change',mom:'ta.mom',roc:'ta.roc',crossover:'ta.crossover',crossunder:'ta.crossunder',cross:'ta.cross',cum:'ta.cum',macd:'ta.macd',bb:'ta.bb',bbw:'ta.bbw',kc:'ta.kc',stoch:'ta.stoch',cci:'ta.cci',mfi:'ta.mfi',wpr:'ta.wpr',linreg:'ta.linreg',alma:'ta.alma',swma:'ta.swma',median:'ta.median',rising:'ta.rising',falling:'ta.falling',barssince:'ta.barssince',valuewhen:'ta.valuewhen',pivothigh:'ta.pivothigh',pivotlow:'ta.pivotlow',supertrend:'ta.supertrend',dmi:'ta.dmi',sar:'ta.sar',vwap:'ta.vwap',fixnan:'ta.fixnan',sum:'math.sum',security:'request.security',abs:'math.abs',max:'math.max',min:'math.min',round:'math.round',floor:'math.floor',ceil:'math.ceil',sqrt:'math.sqrt',pow:'math.pow',log:'math.log',exp:'math.exp',sign:'math.sign',avg:'math.avg',log10:'math.log10',tostring:'str.tostring',tr:'ta.tr'};

// ---------------- çalıştırma ----------------
function run(code,bars,inputs,opts){opts=opts||{};
 NID=0;const lines=logicalLines(code);const P=new Parser(lines);const prog=P.parseBlock(lines.length?lines[0].ind:0);
 const n=bars.c.length,O=bars.o,H=bars.h,L=bars.l,C=bars.c,V=bars.v,Tm=bars.t.map(x=>x<1e11?x*1000:x);
 const plots=[],plotMap={},marks=[],fills=[],fillMap={},bg=new Array(n).fill(null);let bgUsed=false;const marks_=marks,ins=[],insMap={},warn=new Set(),meta={overlay:null,title:null};
 let i=0,curPath='';const states={};const globals={};const fns={};const varInit=new Set();
 let strategyPos=0;
 const ser=(arr)=>({hist:arr});
 const BI={open:ser(O),high:ser(H),low:ser(L),close:ser(C),volume:ser(V),time:ser(Tm),time_close:ser(Tm),
  hl2:ser(C.map((_,k)=>(H[k]+L[k])/2)),hlc3:ser(C.map((_,k)=>(H[k]+L[k]+C[k])/3)),ohlc4:ser(C.map((_,k)=>(O[k]+H[k]+L[k]+C[k])/4)),hlcc4:ser(C.map((_,k)=>(H[k]+L[k]+2*C[k])/4)),
  bar_index:ser(C.map((_,k)=>k))};
 const TRa=C.map((_,k)=>k?Math.max(H[k]-L[k],Math.abs(H[k]-C[k-1]),Math.abs(L[k]-C[k-1])):H[k]-L[k]);BI['ta.tr']=ser(TRa);
 {let s=0;BI['ta.obv']=ser(C.map((c,k)=>{if(k)s+=c>C[k-1]?V[k]:c<C[k-1]?-V[k]:0;return s}))}
 {let s=0;BI['ta.accdist']=ser(C.map((c,k)=>{const r=H[k]-L[k];s+=r?((c-L[k])-(H[k]-c))/r*V[k]:0;return s}))}
 {let d=null,pv=0,vv=0;BI['ta.vwap']=ser(C.map((c,k)=>{const dd=Math.floor(Tm[k]/86400000);if(dd!==d){d=dd;pv=0;vv=0}pv+=(H[k]+L[k]+c)/3*V[k];vv+=V[k];return vv?pv/vv:NaN}))}
 const ctx={cur:nm=>BI[nm].hist[i],tr:()=>TRa[i]};
 const CONSTS={'strategy.long':'long','strategy.short':'short','location.abovebar':'above','location.belowbar':'below','location.top':'above','location.bottom':'below','location.absolute':'abs',
  'shape.triangleup':'tu','shape.triangledown':'td','shape.arrowup':'au','shape.arrowdown':'ad','shape.labelup':'lu','shape.labeldown':'ld','shape.circle':'c','shape.cross':'x','shape.xcross':'x','shape.diamond':'d','shape.square':'s','shape.flag':'f',
  'plot.style_line':'line','plot.style_linebr':'linebr','plot.style_stepline':'line','plot.style_stepline_diamond':'line','plot.style_histogram':'hist','plot.style_columns':'hist','plot.style_area':'line','plot.style_areabr':'line','plot.style_circles':'dots','plot.style_cross':'dots',
  'timeframe.period':'60','timeframe.multiplier':60,'timeframe.isintraday':true,'timeframe.isdaily':false,'timeframe.isweekly':false,'timeframe.ismonthly':false,'timeframe.isminutes':true,'timeframe.isseconds':false,
  'syminfo.ticker':'SYMBOL','syminfo.prefix':'EXCHANGE','syminfo.session':'regular','syminfo.timezone':'Etc/UTC','syminfo.description':'SYMBOL','syminfo.root':'SYMBOL','syminfo.tickerid':'SYMBOL','syminfo.mintick':0.01,'syminfo.pointvalue':1,'syminfo.currency':'USD','syminfo.basecurrency':'BTC','syminfo.type':'crypto',
  'math.pi':Math.PI,'math.e':Math.E,'barmerge.gaps_off':0,'barmerge.gaps_on':1,'barmerge.lookahead_off':0,'barmerge.lookahead_on':1,'display.all':1,'display.none':0,'display.data_window':1,'display.pane':1,
  'hline.style_dashed':1,'hline.style_dotted':1,'hline.style_solid':0,'size.auto':'','size.tiny':'','size.small':'','size.normal':'','size.large':'','size.huge':'',
  'extend.none':0,'extend.left':0,'extend.right':0,'extend.both':0,'xloc.bar_index':'bi','xloc.bar_time':'bt','yloc.price':'p','yloc.abovebar':'above','yloc.belowbar':'below',
  'position.top_left':0,'position.top_center':0,'position.top_right':0,'position.middle_left':0,'position.middle_center':0,'position.middle_right':0,'position.bottom_left':0,'position.bottom_center':0,'position.bottom_right':0,
  'text.align_left':0,'text.align_center':0,'text.align_right':0,'font.family_default':0,'font.family_monospace':0,'order.ascending':1,'order.descending':-1,'alert.freq_once_per_bar':0,'alert.freq_once_per_bar_close':0,'alert.freq_all':0,
  'currency.USD':'USD','currency.NONE':'','scale.right':0,'scale.left':0,'scale.none':0,'format.price':0,'format.volume':0,'format.percent':0,'format.inherit':0,'adjustment.none':0,'session.regular':0,'session.extended':0,'dayofweek.sunday':1,'dayofweek.monday':2,'dayofweek.tuesday':3,'dayofweek.wednesday':4,'dayofweek.thursday':5,'dayofweek.friday':6,'dayofweek.saturday':7};
 for(const k in COL)CONSTS['color.'+k]=COL[k];
 for(const k of['integer','float','bool','source','string','resolution','session','symbol','time','color','price'])CONSTS['input.'+k]='__in_'+k;
 BI.tr=BI['ta.tr'];BI.obv=BI['ta.obv'];BI.vwap=BI['ta.vwap'];BI.accdist=BI['ta.accdist'];
 for(const s of['label.style_label_up','label.style_label_down','label.style_label_left','label.style_label_right','label.style_label_center','label.style_none','label.style_triangleup','label.style_triangledown','label.style_arrowup','label.style_arrowdown','label.style_circle','label.style_cross','label.style_xcross','label.style_diamond','label.style_square','label.style_flag','line.style_solid','line.style_dashed','line.style_dotted','line.style_arrow_left','line.style_arrow_right','line.style_arrow_both'])CONSTS[s]=s;
 const DRAW=/^(label|line|box|table|linefill|polyline|chart\.point)\./;

 // değişken saklama: {hist:[...], isVar}
 function mkVar(scope,name,isVar){const v={hist:new Array(n).fill(undefined),isVar,cur:undefined};scope[name]=v;return v}
 function lookup(scopes,name){for(let k=scopes.length-1;k>=0;k--)if(Object.prototype.hasOwnProperty.call(scopes[k],name))return scopes[k][name];return null}
 function readVar(v,off=0){const j=i-off;if(j<0)return NaN;const x=v.hist[j];return x===undefined?NaN:x}
 function setVar(v,val){v.hist[i]=val}
 function stOf(id){const k=curPath+'/'+id;return states[k]||(states[k]={})}

 function evalBlock(body,scopes){let lastv=NaN;for(const s of body){lastv=evalStmt(s,scopes)}return lastv}
 const BRK={},CNT={};
 function evalStmt(s,scopes){try{switch(s.k){
  case'expr':return ev(s.e,scopes);
  case'fn':fns[s.name]=s;return NaN;
  case'decl':{const top=scopes[scopes.length-1];let v=top[s.name];if(!v||!Object.prototype.hasOwnProperty.call(top,s.name))v=mkVar(top,s.name,s.isVar);
   if(s.isVar){if(v.inited){if(v.hist[i]===undefined)v.hist[i]=v.last;return v.hist[i]}const val=ev(s.e,scopes);v.inited=true;v.hist[i]=val;v.last=val;return val}
   const val=ev(s.e,scopes);v.hist[i]=val;return val}
  case'import':return NaN;
  case'fieldset':{try{ev(s.e,scopes)}catch(_){}return NaN}
  case'assign':{const v=lookup(scopes,s.name);if(!v)throw new PErr('Tanımsız değişken: '+s.name,s.line);let val=ev(s.e,scopes);
   if(s.op!==':='){const cur=readVar(v),r=num(val);val=s.op==='+='?(typeof cur==='string'?cur+val:cur+r):s.op==='-='?cur-r:s.op==='*='?cur*r:s.op==='/='?cur/r:cur%r}
   v.hist[i]=val;if(v.isVar)v.last=val;return val}
  case'tuple':{const val=ev(s.e,scopes);const arr=Array.isArray(val)?val:[val];const top=scopes[scopes.length-1];s.names.forEach((nm,k)=>{if(nm==='_')return;let v=s.op===':='?lookup(scopes,nm):(Object.prototype.hasOwnProperty.call(top,nm)?top[nm]:mkVar(top,nm,s.isVar));if(!v)v=mkVar(top,nm,false);v.hist[i]=arr[k];if(v.isVar)v.last=arr[k]});return NaN}
  case'if':{const c=ev(s.cond,scopes);if(truthy(c))return evalBlock(s.body,scopes.concat([{}]));if(s.els)return evalBlock(s.els,scopes.concat([{}]));return NaN}
  case'for':{const a=num(ev(s.from,scopes)),b=num(ev(s.to,scopes));let st=s.by?Math.abs(num(ev(s.by,scopes))):1;if(!st||isNa(a)||isNa(b))return NaN;const dir=b>=a?1:-1;let guard=0,lv=NaN;
   const sc={};const v=mkVar(sc,s.name,false);for(let k=a;dir>0?k<=b:k>=b;k+=dir*st){if(++guard>100000)throw new PErr('Döngü çok uzun',s.line);v.hist[i]=k;try{lv=evalBlock(s.body,scopes.concat([sc,{}]))}catch(e){if(e===BRK)break;if(e===CNT)continue;throw e}}return lv}
  case'forin':{const arr=ev(s.arr,scopes);if(!Array.isArray(arr))return NaN;const sc={};const vs=s.names.map(nm=>mkVar(sc,nm,false));let lv=NaN;for(let k=0;k<arr.length;k++){if(vs.length===2){vs[0].hist[i]=k;vs[1].hist[i]=arr[k]}else vs[0].hist[i]=arr[k];try{lv=evalBlock(s.body,scopes.concat([sc,{}]))}catch(e){if(e===BRK)break;if(e===CNT)continue;throw e}}return lv}
  case'while':{let guard=0,lv=NaN;while(truthy(ev(s.cond,scopes))){if(++guard>100000)throw new PErr('Döngü çok uzun',s.line);try{lv=evalBlock(s.body,scopes.concat([{}]))}catch(e){if(e===BRK)break;if(e===CNT)continue;throw e}}return lv}
  case'break':throw BRK;case'continue':throw CNT;
 }}catch(e){if(e===BRK||e===CNT)throw e;if(e instanceof PErr||/\(satır \d+\)$/.test(e.message))throw e;throw new PErr(e.message,s.line)}}

 function ev(e,scopes){switch(e.k){
  case'lit':return e.v;
  case'tup':return e.items.map(x=>ev(x,scopes));
  case'name':{const v=lookup(scopes,e.v);if(v)return readVar(v);if(BI[e.v])return BI[e.v].hist[i];if(e.v in CONSTS)return CONSTS[e.v];
   if(e.v==='barstate.islast'||e.v==='barstate.islastconfirmedhistory')return i===n-1;if(e.v==='barstate.isfirst')return i===0;if(e.v==='barstate.isconfirmed'||e.v==='barstate.isnew'||e.v==='barstate.ishistory')return true;if(e.v==='barstate.isrealtime')return false;
   if(e.v==='last_bar_index')return n-1;if(e.v==='last_bar_time')return Tm[n-1];if(e.v==='timenow')return Date.now();if(e.v==='time_close'||e.v==='time_tradingday')return Tm[i]+(n>1?Tm[1]-Tm[0]:0);if(e.v==='strategy.position_size')return SG.pos;if(e.v==='strategy.position_avg_price')return SG.pos?SG.entry:NaN;if(e.v==='strategy.opentrades')return SG.pos?1:0;if(e.v==='strategy.closedtrades')return SG.trades.length;if(e.v==='strategy.netprofit')return (SG.eq-1)*100;if(e.v==='strategy.equity')return SG.eq;
   const d=new Date(Tm[i]);const TD={year:d.getUTCFullYear(),month:d.getUTCMonth()+1,dayofmonth:d.getUTCDate(),dayofweek:d.getUTCDay()+1,hour:d.getUTCHours(),minute:d.getUTCMinutes(),second:d.getUTCSeconds(),weekofyear:Math.ceil(((d-Date.UTC(d.getUTCFullYear(),0,1))/864e5+1)/7)};if(e.v in TD)return TD[e.v];
   if(fns[e.v])return e.v;throw new Error('Tanımsız: '+e.v)}
  case'tern':return truthy(ev(e.c,scopes))?ev(e.a,scopes):ev(e.b,scopes);
  case'not':{const a=ev(e.a,scopes);return !truthy(a)}
  case'neg':return -num(ev(e.a,scopes));
  case'bin':{if(e.op==='and'){return truthy(ev(e.a,scopes))&&truthy(ev(e.b,scopes))}if(e.op==='or'){return truthy(ev(e.a,scopes))||truthy(ev(e.b,scopes))}
   const a=ev(e.a,scopes),b=ev(e.b,scopes);
   if(e.op==='+'&&(typeof a==='string'||typeof b==='string'))return String(isNa(a)?'NaN':a)+String(isNa(b)?'NaN':b);
   if(e.op==='=='||e.op==='!='){let r;if(typeof a==='string'||typeof b==='string'||typeof a==='boolean'||typeof b==='boolean')r=a===b;else r=num(a)===num(b);return e.op==='=='?r:!r}
   const x=num(a),y=num(b);switch(e.op){case'+':return x+y;case'-':return x-y;case'*':return x*y;case'/':return y===0?NaN:x/y;case'%':return x%y;case'<':return x<y;case'>':return x>y;case'<=':return x<=y;case'>=':return x>=y}return NaN}
  case'idx':{const off=Math.round(num(ev(e.ix,scopes)));
   if(e.a.k==='name'){const v=lookup(scopes,e.a.v);if(v)return readVar(v,off);if(BI[e.a.v]){const j=i-off;return j>=0?BI[e.a.v].hist[j]:NaN}}
   const st=stOf(e.id);const val=ev(e.a,scopes);if(Array.isArray(val)&&val.__arr)return val[off];(st.h||(st.h=[]))[i]=val;const j=i-off;return j>=0&&st.h[j]!==undefined?st.h[j]:NaN}
  case'mem':{const o=ev(e.o,scopes);if(o&&typeof o==='object'&&e.v in o)return o[e.v];return NaN}
  case'ifx':return evalStmt(e.n,scopes);
  case'switch':{const subj=e.subj?ev(e.subj,scopes):undefined;for(const cs of e.cases){if(!cs.c)return evalBlock(cs.body,scopes.concat([{}]));const cv=ev(cs.c,scopes);if(e.subj?cv===subj||(typeof cv==='number'&&num(subj)===cv):truthy(cv))return evalBlock(cs.body,scopes.concat([{}]))}return NaN}
  case'call':return call(e,scopes);
 }throw new Error('İfade türü?')}

 function argv(e,scopes,name){const sig=SIG[name]||[];const A=e.args.map(a=>ev(a,scopes));const out=A.slice();for(const k in e.named){const ix=sig.indexOf(k);const val=ev(e.named[k],scopes);if(ix>=0)out[ix]=val;else out[k]=val}return out}
 function arrM(name){return name.startsWith('array.')?name.slice(6):null}

 const LIBS={};
 function call(e,scopes){let name=e.f.k==='name'?e.f.v:null;
  {let root=e.f;while(root&&root.k==='mem')root=root.o;const rn=root&&root.k==='name'?String(root.v).split('.')[0]:null;if(rn&&LIBS[rn]){for(const a of e.args)try{ev(a,scopes)}catch(_){}return{__draw:true}}}
  if(name==='map.new'||(name&&name.startsWith('map.new')))return{__draw:true};
  // method çağrısı: obj.push(x) gibi
  if(e.f.k==='mem'||(name&&name.includes('.')&&!/^(ta|math|str|color|input|request|strategy|array|label|line|box|table|linefill|polyline|chart|timeframe|syminfo|ticker|runtime|log|matrix|map|alert)\./.test(name))){
   let objE,meth;if(e.f.k==='mem'){objE=e.f.o;meth=e.f.v}else{const p=name.lastIndexOf('.');objE={k:'name',v:name.slice(0,p)};meth=name.slice(p+1)}
   let obj;try{obj=ev(objE,scopes)}catch(_){obj=null}
   if(Array.isArray(obj)&&obj.__arr){const rest=e.args.map(a=>ev(a,scopes));return ARR(meth,[obj,...rest],e)}
   if(obj&&typeof obj==='object'&&obj.__draw)return obj;
   if(obj===null||isNa(obj))return NaN;
   throw new Error('Desteklenmeyen metot: .'+meth+'()')}
  if(!name)throw new Error('Desteklenmeyen çağrı');
  if(fns[name])return callUser(fns[name],e,scopes);
  if(ALIAS[name]&&!fns[name])name=ALIAS[name];
  const A=argv(e,scopes,name);
  if(name.startsWith('ta.')){const f=name.slice(3),st=stOf(e.id);
   switch(f){
    case'sma':case'ema':case'rma':case'wma':case'hma':case'rsi':case'stdev':case'variance':case'dev':case'roc':case'linreg':case'median':case'rising':case'falling':case'cci':return TA[f](st,A[0],A[1],A[2]);
    case'swma':return TA.swma(st,A[0]);
    case'vwma':return TA.vwma(st,A[0],A[1],ctx.cur('volume'));
    case'highest':case'lowest':case'highestbars':case'lowestbars':return A.length===1?TA[f](st,f.startsWith('high')?ctx.cur('high'):ctx.cur('low'),A[0]):TA[f](st,A[0],A[1]);
    case'change':case'mom':return TA[f](st,A[0],A[1]==null?1:A[1]);
    case'crossover':case'crossunder':case'cross':return TA[f](st,A[0],A[1]);
    case'cum':return TA.cum(st,A[0]);
    case'atr':return TA.atr(st,A[0],ctx);
    case'tr':return TRa[i];
    case'macd':return TA.macd(st,A[0],A[1],A[2],A[3]);
    case'bb':return TA.bb(st,A[0],A[1],A[2]);case'bbw':return TA.bbw(st,A[0],A[1],A[2]);
    case'kc':return TA.kc(st,A[0],A[1],A[2],A[3],ctx);
    case'stoch':return TA.stoch(st,A[0],A[1],A[2],A[3]);
    case'mfi':return TA.mfi(st,A[0],A[1],ctx);
    case'wpr':return TA.wpr(st,A[0],ctx);
    case'alma':return TA.alma(st,A[0],A[1],A[2]==null?0.85:A[2],A[3]==null?6:A[3]);
    case'barssince':return TA.barssince(st,A[0]);
    case'valuewhen':return TA.valuewhen(st,A[0],A[1],A[2]==null?0:A[2]);
    case'pivothigh':return A.length===2?TA.pivothigh(st,ctx.cur('high'),A[0],A[1]):TA.pivothigh(st,A[0],A[1],A[2]);
    case'pivotlow':return A.length===2?TA.pivotlow(st,ctx.cur('low'),A[0],A[1]):TA.pivotlow(st,A[0],A[1],A[2]);
    case'supertrend':return TA.supertrend(st,A[0],A[1],ctx);
    case'dmi':return TA.dmi(st,A[0],A[1],ctx);
    case'sar':return TA.sar(st,A[0],A[1],A[2],ctx);
    case'vwap':return A.length?TA.vwap(st,A[0],ctx):BI['ta.vwap'].hist[i];
    case'obv':return BI['ta.obv'].hist[i];
   }throw new Error('Desteklenmeyen fonksiyon: '+name)}
  if(name.startsWith('math.')){const f=name.slice(5),x=A.map(num);switch(f){
    case'abs':return Math.abs(x[0]);case'max':return Math.max(...x);case'min':return Math.min(...x);case'round':{if(x[1]>0){const p=10**x[1];return Math.round(x[0]*p)/p}return Math.round(x[0])}case'floor':return Math.floor(x[0]);case'ceil':return Math.ceil(x[0]);
    case'sqrt':return Math.sqrt(x[0]);case'pow':return Math.pow(x[0],x[1]);case'log':return Math.log(x[0]);case'log10':return Math.log10(x[0]);case'exp':return Math.exp(x[0]);case'sign':return Math.sign(x[0]);case'avg':return x.reduce((a,b)=>a+b,0)/x.length;
    case'sum':return TA.sum(stOf(e.id),A[0],A[1]);case'random':return Math.random()*((x[1]??1)-(x[0]??0))+(x[0]??0);case'round_to_mintick':return Math.round(x[0]*100)/100;case'todegrees':return x[0]*180/Math.PI;case'toradians':return x[0]*Math.PI/180;
    case'sin':return Math.sin(x[0]);case'cos':return Math.cos(x[0]);case'tan':return Math.tan(x[0]);case'atan':return Math.atan(x[0]);case'asin':return Math.asin(x[0]);case'acos':return Math.acos(x[0]);}
   throw new Error('Desteklenmeyen fonksiyon: '+name)}
  if((name==='time'||name==='time_close')&&A.length){const tk=tfKey(A[0]);const t0=Tm[i];if(tk==null)return NaN;if(!tk)return name==='time'?t0:t0+(Tm[1]-Tm[0]||60000);
    const k=+tk.slice(0,-1),u=tk.slice(-1),d=new Date(t0);let st,en;
    if(u==='m'||u==='h'||u==='d'){const ms=k*SECS[u]*1000;st=Math.floor(t0/ms)*ms;en=st+ms}
    else if(u==='w'){const day=Math.floor(t0/864e5);const mon=day-((new Date(day*864e5).getUTCDay()+6)%7);st=mon*864e5;en=st+k*7*864e5}
    else{const tot=d.getUTCFullYear()*12+d.getUTCMonth();const sm=tot-(tot%k);st=Date.UTC(Math.floor(sm/12),sm%12,1);const em=sm+k;en=Date.UTC(Math.floor(em/12),em%12,1)}
    return name==='time'?st:en}
   if(name==='color'&&A.length===1)return A[0];
   if(name==='nz'){const a=A[0];return isNa(a)?(A[1]==null?0:A[1]):a}
  if(name==='na')return isNa(A[0]);
  if(name==='int')return isNa(A[0])?NaN:Math.trunc(num(A[0]));if(name==='float')return num(A[0]);if(name==='bool')return truthy(A[0]);if(name==='string')return String(A[0]);
  if(name==='fixnan')return TA.fixnan(stOf(e.id),A[0]);
  if(['indicator','study','strategy'].includes(name)){if(meta.title==null){meta.title=A[0]||null;const ov=A[2];meta.overlay=ov==null?(name==='strategy'):!!ov}return NaN}
  if(name==='input'||name.startsWith('input.')){const def=A[0];const a0=e.args[0]||e.named.defval;if(name==='input.source'||(a0&&a0.k==='name'&&BI[a0.v]))return def;const title=String(A[1]!=null?A[1]:(e.named.title?A.title:'Girdi '+(ins.length+1)));
   if(typeof def==='number'||typeof def==='boolean'){const key=e.id;if(!insMap[key]){insMap[key]={name:title,def};if(name==='input.float'||A.type==='__in_float'||(e.named.type&&e.named.type.v==='input.float'))insMap[key].float=1;ins.push(insMap[key])}if(inputs&&title in inputs)return inputs[title];return def}
   return def}
  if(name==='color.new')return colNew(A[0],A[1]);
  if(name==='color.rgb'){const t=A[3]==null?0:num(A[3]);return'rgba('+Math.round(num(A[0]))+','+Math.round(num(A[1]))+','+Math.round(num(A[2]))+','+(+(1-t/100).toFixed(3))+')'}
  if(name==='color.from_gradient'){const v=num(A[0]),lo=num(A[1]),hi=num(A[2]);const f=hi-lo?Math.max(0,Math.min(1,(v-lo)/(hi-lo))):0;const a=rgbOf(A[3]),b=rgbOf(A[4]);if(!a||!b)return A[4];return'rgba('+a.slice(0,3).map((q,k)=>Math.round(q+(b[k]-q)*f)).join(',')+','+(a[3]+(b[3]-a[3])*f).toFixed(3)+')'}
  if(name==='color.r'||name==='color.g'||name==='color.b'){const r=rgbOf(A[0]);return r?r['rgb'.indexOf(name.slice(-1))]:NaN}if(name==='color.t'){const r=rgbOf(A[0]);return r?Math.round((1-r[3])*100):NaN}
  if(name==='request.security'){const val=A[2];if(secRec){(secRec[e.id]||(secRec[e.id]=new Array(n)))[i]=val;return val}
   const tk=tfKey(A[1]);if(!tk||tfSec(tk)<=ltfStep){return val}
   const H_=opts.htf&&opts.htf[tk];if(!H_){secNeed.add(tk);warn.add('request.security: '+tk+' verisi yüklenemedi, mevcut grafikte hesaplandı');return val}
   const key=e.id+'|'+tk;let sm=secMap[key];if(!sm){const rec=H_.rec&&H_.rec[e.id];sm=secMap[key]={rec,T:H_.t,step:tfSec(tk),j:-1}}if(!sm.rec)return val;
   const ltClose=bars.t[i]+ltfStep;while(sm.j+1<sm.T.length&&sm.T[sm.j+1]+sm.step<=ltClose)sm.j++;
   if(i===n-1&&sm.j+1<sm.T.length&&sm.T[sm.j+1]<=bars.t[i])return sm.rec[sm.j+1];return sm.j>=0?sm.rec[sm.j]:NaN}
  if(name.startsWith('str.')||name==='tostring'){const f=name.replace('str.','');if(f==='tostring'){const v=A[0];if(typeof v==='number'){if(isNa(v))return'NaN';return String(+v.toFixed(8))}return String(v)}
   if(f==='format'){let s=String(A[0]);return s.replace(/\{(\d+)(,[^}]*)?\}/g,(_,k)=>{const v=A[+k+1];return typeof v==='number'?String(+v.toFixed(4)):String(v)})}
   if(f==='length')return String(A[0]).length;if(f==='contains')return String(A[0]).includes(A[1]);if(f==='upper')return String(A[0]).toUpperCase();if(f==='lower')return String(A[0]).toLowerCase();if(f==='replace_all')return String(A[0]).split(A[1]).join(A[2]);if(f==='tonumber')return parseFloat(A[0]);if(f==='startswith')return String(A[0]).startsWith(A[1]);if(f==='endswith')return String(A[0]).endsWith(A[1]);if(f==='substring')return String(A[0]).substring(A[1],A[2]);
   return ''}
  if(name==='plot'){const st=e.id;let p=plotMap[st];const title=String(A[1]!=null?A[1]:'Çizgi '+(plots.length+1));
   if(!p){p=plotMap[st]={name:title,data:new Array(n).fill(null),colors:new Array(n).fill(null),color:null,type:'line',ix:plots.length};plots.push(p)}
   const v=num(A[0]);p.data[i]=isNa(v)?null:v;const c=A[2];if(typeof c==='string'){p.colors[i]=c;if(!p.color)p.color=c}const sty=A[4];if(sty==='hist'||sty==='dots')p.type=sty;if(sty==='linebr')p.gap=1;return{__plot:p.ix}}
  if(name==='hline'){const st=e.id;let p=plotMap[st];if(!p){p=plotMap[st]={name:String(A[1]||'Seviye'),data:new Array(n).fill(null),colors:null,color:typeof A[2]==='string'?A[2]:'#787b86',type:'line',ix:plots.length};plots.push(p)}p.data[i]=num(A[0]);return{__plot:p.ix}}
  if(name==='plotshape'||name==='plotchar'||name==='plotarrow'){const v=A[0];const on=name==='plotarrow'?num(v)!==0&&!isNa(v):truthy(v);if(!on)return NaN;
   let up;const loc=name==='plotchar'?A[3]:A[3],sty=name==='plotshape'?A[2]:null;if(name==='plotarrow')up=num(v)>0;else if(loc==='below')up=true;else if(loc==='above')up=false;else up=!(sty==='td'||sty==='ad'||sty==='ld');
   const txt=String(A[6]||(name==='plotchar'?A[2]:'')||A[1]||(up?'▲':'▼'));const col=name==='plotarrow'?(up?A[2]:A[3]):A[4];marks.push({i,t:txt.slice(0,12),up,c:typeof col==='string'?col:null});return NaN}
  if(name==='plotcandle'||name==='plotbar'){const st=e.id;let p=plotMap[st];if(!p){p=plotMap[st]={name:String(A[4]||'Mum'),data:new Array(n).fill(null),color:typeof A[5]==='string'?A[5]:null,type:'ohlc'};plots.push(p)}
   const q=[A[0],A[1],A[2],A[3]].map(num);if(q.some(isNa))p.data[i]=null;else{if(typeof A[5]==='string')q.push(A[5]);p.data[i]=q}return NaN}
  if(name==='label.new'){const txt=A[2];if(txt&&String(txt).length<=12){const x=num(A[0]);let bi=i;if(!isNa(x)){if(x>1e11){bi=-1;for(let k=0;k<n;k++)if(Tm[k]===x){bi=k;break}}else bi=Math.round(x)}
    const sty=String(A[6]||'');const up=/up|below/.test(sty)||A[4]==='below';if(bi>=0&&bi<n)marks.push({i:bi,t:String(txt).slice(0,12),up,c:typeof A[5]==='string'?A[5]:null,lbl:1})}
   return{__draw:1}}
  if(DRAW.test(name))return{__draw:1};
  if(name==='strategy.entry'||name==='strategy.order'){SG.used=true;const d=A[1]==='short'?-1:1;SG.pend=SG.pend.filter(q=>q.k!=='entry');SG.pend.push({k:'entry',d});return NaN}
  if(name==='strategy.close'||name==='strategy.close_all'){SG.used=true;SG.pend.push({k:'close'});return NaN}
  if(name==='strategy.exit'){SG.used=true;const st=num(A.stop),lm=num(A.limit),pr=num(A.profit),ls=num(A.loss),tk=0.01;
   if(!isNa(st))SG.exitStop=st;if(!isNa(lm))SG.exitLim=lm;
   if(SG.pos&&!isNa(SG.entry)){if(isNa(st)&&!isNa(ls))SG.exitStop=SG.entry-SG.pos*ls*tk;if(isNa(lm)&&!isNa(pr))SG.exitLim=SG.entry+SG.pos*pr*tk}return NaN}
  if(name==='strategy.cancel'||name==='strategy.cancel_all'){SG.pend=[];return NaN}
  if(name.startsWith('strategy.'))return NaN;
  if(name.startsWith('array.')){const f=name.slice(6);if(f.startsWith('new')||f==='from'){let a;if(f==='from')a=A.slice();else{const sz=Math.max(0,Math.round(num(A[0]||0)));a=new Array(sz).fill(A[1]===undefined?NaN:A[1])}a.__arr=1;return a}return ARR(f,A,e)}
  if(name==='fill'){const a=A[0],b=A[1];if(a&&b&&a.__plot!=null&&b.__plot!=null){let f=fillMap[e.id];if(!f){f=fillMap[e.id]={a:a.__plot,b:b.__plot,colors:new Array(n).fill(null)};fills.push(f)}const c=A[2]!==undefined?A[2]:A.color;f.colors[i]=typeof c==='string'?c:(c===undefined?'rgba(41,98,255,0.1)':null)}return NaN}
  if(name==='bgcolor'){const c=A[0]!==undefined?A[0]:A.color;if(typeof c==='string'){bg[i]=c;bgUsed=true}return NaN}
  if(name==='alertcondition'){if(truthy(A[0]))alerts.push({i,title:String(A.title!=null?A.title:(A[1]!=null?A[1]:'Alarm koşulu')),msg:String(A.message!=null?A.message:(A[2]!=null?A[2]:'')),k:e.id});return NaN}
  if(name==='alert'){alerts.push({i,title:'Gösterge alarmı',msg:String(A[0]!=null?A[0]:A.message||''),k:e.id});return NaN}
  if(['barcolor','runtime.log','log.info','log.warning','log.error','max_bars_back'].includes(name))return NaN;
  if(name==='runtime.error')throw new Error(String(A[0]));
  if(name==='timestamp'){const x=A.map(num);if(x.length>=3)return Date.UTC(x[0],x[1]-1,x[2],x[3]||0,x[4]||0,x[5]||0);return NaN}
  if(['year','month','dayofmonth','dayofweek','hour','minute','second'].includes(name)){const d=new Date(num(A[0]));return{year:d.getUTCFullYear(),month:d.getUTCMonth()+1,dayofmonth:d.getUTCDate(),dayofweek:d.getUTCDay()+1,hour:d.getUTCHours(),minute:d.getUTCMinutes(),second:d.getUTCSeconds()}[name]}
  if(name==='timeframe.in_seconds')return 3600;if(name==='timeframe.change')return false;if(name==='ticker.new'||name==='ticker.modify'||name==='ticker.heikinashi')return'SYMBOL';
  throw new Error('Desteklenmeyen fonksiyon: '+name)}

 function ARR(f,A,e){const a=A[0];if(!Array.isArray(a))return NaN;switch(f){
  case'push':a.push(A[1]);return NaN;case'unshift':a.unshift(A[1]);return NaN;case'pop':return a.pop();case'shift':return a.shift();case'get':return a[Math.round(num(A[1]))];case'set':a[Math.round(num(A[1]))]=A[2];return NaN;
  case'size':return a.length;case'clear':a.length=0;return NaN;case'sum':return a.reduce((x,y)=>x+num(y),0);case'avg':return a.length?a.reduce((x,y)=>x+num(y),0)/a.length:NaN;
  case'max':return a.length?Math.max(...a.map(num)):NaN;case'min':return a.length?Math.min(...a.map(num)):NaN;case'first':return a[0];case'last':return a[a.length-1];
  case'remove':return a.splice(Math.round(num(A[1])),1)[0];case'insert':a.splice(Math.round(num(A[1])),0,A[2]);return NaN;case'includes':return a.includes(A[1]);case'indexof':return a.indexOf(A[1]);
  case'stdev':{const m=a.reduce((x,y)=>x+y,0)/a.length;return Math.sqrt(a.reduce((x,y)=>x+(y-m)**2,0)/a.length)}case'sort':a.sort((x,y)=>(A[1]===-1?-1:1)*(x-y));return NaN;case'reverse':a.reverse();return NaN;
  case'copy':{const b=a.slice();b.__arr=1;return b}case'slice':{const b=a.slice(A[1],A[2]);b.__arr=1;return b}case'fill':a.fill(A[1]);return NaN;case'median':{const q=a.slice().sort((x,y)=>x-y),m=q.length;return m?(m%2?q[(m-1)/2]:(q[m/2-1]+q[m/2])/2):NaN}
  case'concat':a.push(...A[1]);return a;case'join':return a.join(A[1]==null?',':A[1]);
 }throw new Error('Desteklenmeyen dizi fonksiyonu: array.'+f)}

 function callUser(fn,e,scopes){const vals=e.args.map(a=>ev(a,scopes));const named={};for(const k in e.named)named[k]=ev(e.named[k],scopes);
  const saved=curPath;curPath=saved+'/'+e.id;const fr=states[curPath+'#f']||(states[curPath+'#f']={vars:{}});const sc=fr.vars;
  fn.params.forEach((p,k)=>{let v=k<vals.length?vals[k]:p.name in named?named[p.name]:p.def?ev(p.def,scopes):NaN;const vr=sc[p.name]||mkVar(sc,p.name,false);vr.hist[i]=v});
  try{const loc=fr.loc||(fr.loc={});return evalBlock(fn.body,[scopes[0],sc,loc])}finally{curPath=saved}}

 // ---- strateji motoru ----
 const SG={pos:0,entry:NaN,entryI:-1,pend:[],exitStop:NaN,exitLim:NaN,trades:[],eq:1,peak:1,dd:0,used:false};
 function closePos(px,why,bi){if(!SG.pos)return;const r=SG.pos*(px-SG.entry)/SG.entry;SG.trades.push({d:SG.pos,e:SG.entry,x:px,r,i0:SG.entryI,i1:bi});SG.eq*=1+r;if(SG.eq>SG.peak)SG.peak=SG.eq;SG.dd=Math.max(SG.dd,1-SG.eq/SG.peak);
  if(why!=='ÇEVİR')marks.push({i:bi,t:why,up:SG.pos<0,c:why==='TP'?'#089981':why==='SL'?'#f23645':'#787b86'});SG.pos=0;SG.entry=NaN;SG.exitStop=NaN;SG.exitLim=NaN}
 function openPos(d,px,bi){SG.pos=d;SG.entry=px;SG.entryI=bi;marks.push({i:bi,t:d>0?'AL':'SAT',up:d>0,c:null})}
 function stratBarStart(){if(!SG.pend.length&&!SG.pos)return;const o=O[i],h=H[i],l=L[i];
  for(const q of SG.pend){if(q.k==='entry'){if(SG.pos===q.d)continue;if(SG.pos)closePos(o,'ÇEVİR',i);openPos(q.d,o,i)}else if(q.k==='close'){if(SG.pos)closePos(o,'KAPAT',i)}}
  SG.pend=[];
  if(SG.pos&&i>SG.entryI){const st=SG.exitStop,lm=SG.exitLim;
   if(SG.pos>0){if(!isNa(st)&&l<=st)closePos(Math.min(o,st),'SL',i);else if(!isNa(lm)&&h>=lm)closePos(Math.max(o,lm),'TP',i)}
   else{if(!isNa(st)&&h>=st)closePos(Math.max(o,st),'SL',i);else if(!isNa(lm)&&l<=lm)closePos(Math.min(o,lm),'TP',i)}}}
 const alerts=[];
 // ---- başka zaman dilimi (request.security) ----
 const secRec=opts.secRecord?{}:null,secNeed=new Set(),secMap={};
 const ltfStep=n>1?(bars.t[1]-bars.t[0]):60;
 function tfKey(tf){tf=String(tf||'').trim().toUpperCase();if(!tf)return'';let m=tf.match(/^(\d*)([SDWM]?)$/);if(!m)m=tf.match(/^(\d+)(H)$/);if(!m)return null;const k=+(m[1]||1),u=m[2];
  if(u==='H')return k+'h';if(u==='D')return k+'d';if(u==='W')return k+'w';if(u==='M')return k+'M';if(u==='S')return null;
  if(k%60===0&&k<1440)return(k/60)+'h';if(k>=1440&&k%1440===0)return(k/1440)+'d';return k+'m'}
 const SECS={m:60,h:3600,d:86400,w:604800,M:2592000};const tfSec=k=>k?(+k.slice(0,-1))*SECS[k.slice(-1)]:0;
 const G=globals;const scopes=[G];
 // fonksiyonları önce kaydet
 for(const s of prog)if(s.k==='fn')fns[s.name]=s;
 for(const s of prog)if(s.k==='import'&&s.alias){LIBS[s.alias]=s.path;}
 {const lk=Object.values(LIBS);if(lk.length)warn.add('Harici kütüphane desteklenmiyor ('+lk.join(', ')+'): bu kütüphaneleri kullanan kısım (tablo vb.) atlandı, indikatörün geri kalanı çalışıyor')}
 for(i=0;i<n;i++){
  stratBarStart();
  // var değişkenleri taşı
  for(const k in G){const v=G[k];if(v.isVar&&v.inited&&v.hist[i]===undefined)v.hist[i]=v.last}
  for(const k in states){const fr=states[k];if(fr.vars){for(const sc of[fr.vars,fr.loc||{}])for(const nm in sc){const v=sc[nm];if(v.isVar&&v.inited&&v.hist[i]===undefined)v.hist[i]=v.last}}}
  evalBlock(prog,scopes)}
 if(secRec)return{secRec};
 let ST=null;if(SG.used){const T_=SG.trades,w=T_.filter(t=>t.r>0),gp=w.reduce((a,t)=>a+t.r,0),gl=-T_.filter(t=>t.r<=0).reduce((a,t)=>a+t.r,0);
  ST={trades:T_.length,win:T_.length?w.length/T_.length*100:0,net:(SG.eq-1)*100,dd:SG.dd*100,pf:gl?gp/gl:(gp?Infinity:0),open:SG.pos,openR:SG.pos?SG.pos*(C[n-1]-SG.entry)/SG.entry*100:0,last:T_.slice(-50).map(t=>({d:t.d,e:t.e,x:t.x,r:t.r*100,t0:bars.t[t.i0],t1:bars.t[t.i1]}))}}
 const AL=alerts.filter(a=>a.i>=n-2).map(a=>({title:a.title,msg:a.msg,k:a.k,t:bars.t[a.i],last:a.i===n-1}));
 const P2=plots.map(p=>({name:p.name,data:p.data,color:p.color,type:p.type,gap:p.gap||0,colors:p.colors&&p.colors.some(c=>c&&c!==p.color)?p.colors:null}));
 return{P:P2,M:marks.slice(-400),I:ins,W:[...warn],meta,F:fills.map(f=>({a:f.a,b:f.b,colors:f.colors})),BG:bgUsed?bg:null,ST,AL,need:[...secNeed]}}

function runAll(code,bars,inputs,htf){const opts={};if(htf){opts.htf={};for(const k in htf){const hb=htf[k];try{const r=run(code,hb,inputs,{secRecord:true});opts.htf[k]={t:hb.t,rec:r.secRec}}catch(e){}}}return run(code,bars,inputs,opts)}
const isPine=code=>/^\s*\/\/\s*@version|^\s*(indicator|study|strategy)\s*\(/m.test(code);
return{run:runAll,isPine}})();
if(typeof module!=='undefined')module.exports=PINE;
