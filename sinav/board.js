(function(){
var API='https://script.google.com/macros/s/AKfycby10kCBj2kCEICbognXNwT-_xnJu_MdmTwEGJQitY6sHjbGwYMndoE77Jz84ZsiMeGn/exec?board=1';
var TX={
 tr:{t:'🏆 Başarı Tablosu',s:'Trader Sınavını geçenler: yılı kârla bitirdiler, düşüşü %20\'nin altında tuttular, en az 30 işlem yaptılar.',fin:'kişi sınavı bitirdi',pass:'kişi başarılı oldu',
  h:['#','Trader','Eğitim','Kâr','En büyük düşüş','İşlem','Tarih'],e:'Henüz sınavı geçen yok. İlk başarılı trader sen ol!',go:'Eğitimleri incele →',ld:'Yükleniyor…',
  b:{temel:'Temel Trader',smc:'SMC & ICT',form:'Formasyon'}},
 en:{t:'🏆 Hall of Fame',s:'Traders who passed the exam: finished the year in profit, kept drawdown under 20% and made at least 30 trades.',fin:'finished the exam',pass:'passed',
  h:['#','Trader','Course','Profit','Max drawdown','Trades','Date'],e:'Nobody has passed yet. Be the first successful trader!',go:'See the courses →',ld:'Loading…',
  b:{temel:'Trader Basics',smc:'SMC & ICT',form:'Chart Patterns'}}
};
var CSS='.tfb{margin:26px 0;background:linear-gradient(160deg,rgba(255,193,7,.10),#0f1420 55%);border:1.5px solid rgba(255,193,7,.45);border-radius:18px;padding:22px 24px}'+
'.tfb h2{margin:0 0 6px;font-size:26px;color:#fff;font-weight:900}.tfb .tfs{color:#9aa3b5;font-size:14px;margin:0 0 14px;line-height:1.5}'+
'.tfb .tfc{display:flex;gap:10px;flex-wrap:wrap;margin-bottom:14px}.tfb .tfc div{background:#121826;border:1px solid #232a3a;border-radius:12px;padding:9px 14px;color:#c3c8d4;font-size:14px}.tfb .tfc b{color:#ffc107;font-size:20px;margin-right:6px}'+
'.tfb table{width:100%;border-collapse:collapse;font-size:14px}.tfb th{color:#8a93a6;font-weight:600;text-align:left;padding:8px 10px;border-bottom:1px solid #232a3a;white-space:nowrap}'+
'.tfb td{padding:10px;border-bottom:1px solid #1a2030;color:#e6e9f0;white-space:nowrap}.tfb tr:first-child td{border-top:0}.tfb .g{color:#00e676;font-weight:800}.tfb .rk{color:#ffc107;font-weight:900}'+
'.tfb .tw{overflow-x:auto}.tfb .em{text-align:center;padding:22px 10px;color:#c3c8d4;font-size:16px}.tfb .em a{display:inline-block;margin-top:12px;background:linear-gradient(90deg,#f5c542,#ffdd75);color:#111;font-weight:800;padding:11px 22px;border-radius:12px;text-decoration:none}';
function esc(s){return String(s).replace(/[&<>"']/g,function(c){return{'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]})}
function run(el){
 var l=(el.getAttribute('data-l')||'tr').slice(0,2);var T=TX[l]||TX.en;var hub=el.getAttribute('data-hub')||'/egitim/';
 if(!document.getElementById('tfb-css')){var st=document.createElement('style');st.id='tfb-css';st.textContent=CSS;document.head.appendChild(st)}
 el.innerHTML='<div class="tfb"><h2>'+T.t+'</h2><p class="tfs">'+T.s+'</p><div class="tfbody"><div class="em">'+T.ld+'</div></div></div>';
 var body=el.querySelector('.tfbody');
 fetch(API).then(function(r){return r.json()}).then(function(d){
  var cnt='<div class="tfc"><div><b>'+(d.fin||0)+'</b>'+T.fin+'</div><div><b>'+(d.pass||0)+'</b>'+T.pass+'</div></div>';
  if(!d.list||!d.list.length){body.innerHTML=cnt+'<div class="em">'+T.e+'<br><a href="'+hub+'">'+T.go+'</a></div>';return}
  var h='<div class="tw"><table><tr>'+T.h.map(function(x){return'<th>'+x+'</th>'}).join('')+'</tr>';
  d.list.forEach(function(r,i){h+='<tr><td class="rk">'+(i<3?['🥇','🥈','🥉'][i]:(i+1))+'</td><td><b>'+esc(r.n)+'</b></td><td>'+esc(T.b[r.b]||r.b||'')+'</td><td class="g">+'+Number(r.p).toFixed(2)+'%</td><td>'+Number(r.dd).toFixed(2)+'%</td><td>'+esc(r.t)+'</td><td>'+esc(r.d)+'</td></tr>'});
  body.innerHTML=cnt+h+'</table></div>';
 }).catch(function(){el.style.display='none'});
}
function init(){var a=document.querySelectorAll('[data-tfboard]');for(var i=0;i<a.length;i++)run(a[i])}
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',init);else init();
})();
