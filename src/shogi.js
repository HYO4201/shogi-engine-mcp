/* Shogi engine: positions, legal moves, USI parsing, Japanese notation */
const NAME={P:'歩',L:'香',N:'桂',S:'銀',G:'金',B:'角',R:'飛',K:'玉'};
const PNAME={P:'と',L:'成香',N:'成桂',S:'成銀',B:'馬',R:'龍'};
const GLYPH={P:'歩',L:'香',N:'桂',S:'銀',G:'金',B:'角',R:'飛',K:'玉'};
const PGLYPH={P:'と',L:'杏',N:'圭',S:'全',B:'馬',R:'龍'};
const HAND_ORDER=['R','B','G','S','N','L','P'];
const ZEN='０１２３４５６７８９',KAN=['','一','二','三','四','五','六','七','八','九'];
const ORTH=[[0,-1],[0,1],[-1,0],[1,0]],DIAG=[[-1,-1],[1,-1],[-1,1],[1,1]];
const GOLD=[[0,-1],[-1,-1],[1,-1],[-1,0],[1,0],[0,1]];
const SILV=[[0,-1],[-1,-1],[1,-1],[-1,1],[1,1]];
const idx=(f,r)=>(r-1)*9+(f-1);
const ok=(f,r)=>f>=1&&f<=9&&r>=1&&r<=9;

function initPos(){
  const b=Array(81).fill(null);
  const back=['L','N','S','G','K','G','S','N','L'];
  for(let f=1;f<=9;f++){
    b[idx(f,9)]={t:back[f-1],p:false,o:0};b[idx(f,1)]={t:back[f-1],p:false,o:1};
    b[idx(f,7)]={t:'P',p:false,o:0};b[idx(f,3)]={t:'P',p:false,o:1};
  }
  b[idx(8,8)]={t:'B',p:false,o:0};b[idx(2,8)]={t:'R',p:false,o:0};
  b[idx(2,2)]={t:'B',p:false,o:1};b[idx(8,2)]={t:'R',p:false,o:1};
  return {b,h:[{},{}],turn:0};
}
function clone(pos){return {b:pos.b.map(x=>x&&{...x}),h:[{...pos.h[0]},{...pos.h[1]}],turn:pos.turn};}

function pattern(pc){
  if(pc.p){
    if(pc.t==='B')return {st:ORTH,sl:DIAG};
    if(pc.t==='R')return {st:DIAG,sl:ORTH};
    return {st:GOLD,sl:[]};
  }
  switch(pc.t){
    case 'P':return {st:[[0,-1]],sl:[]};
    case 'L':return {st:[],sl:[[0,-1]]};
    case 'N':return {st:[[-1,-2],[1,-2]],sl:[]};
    case 'S':return {st:SILV,sl:[]};
    case 'G':return {st:GOLD,sl:[]};
    case 'K':return {st:ORTH.concat(DIAG),sl:[]};
    case 'B':return {st:[],sl:DIAG};
    case 'R':return {st:[],sl:ORTH};
  }
}
// squares a piece at (f,r) reaches (ignoring own-piece blocking at destination for attack purposes handled by caller)
function reach(pos,f,r){
  const pc=pos.b[idx(f,r)],s=pc.o===0?1:-1,out=[],{st,sl}=pattern(pc);
  for(const [dx,dy] of st){const nf=f+dx*s,nr=r+dy*s;if(ok(nf,nr))out.push([nf,nr]);}
  for(const [dx,dy] of sl){let nf=f+dx*s,nr=r+dy*s;
    while(ok(nf,nr)){out.push([nf,nr]);if(pos.b[idx(nf,nr)])break;nf+=dx*s;nr+=dy*s;}}
  return out;
}
function attacked(pos,f,r,by){
  for(let ff=1;ff<=9;ff++)for(let rr=1;rr<=9;rr++){const pc=pos.b[idx(ff,rr)];
    if(pc&&pc.o===by&&reach(pos,ff,rr).some(([a,c])=>a===f&&c===r))return true;}
  return false;
}
function kingSq(pos,o){for(let i=0;i<81;i++){const pc=pos.b[i];if(pc&&pc.o===o&&pc.t==='K')return [i%9+1,Math.floor(i/9)+1];}return null;}
function inCheck(pos,o){const k=kingSq(pos,o);return k?attacked(pos,k[0],k[1],1-o):false;}
const inZone=(o,r)=>o===0?r<=3:r>=7;
function mustPromote(t,o,r){const rr=o===0?r:10-r;return (t==='P'||t==='L')&&rr===1||t==='N'&&rr<=2;}
const canProm=t=>t!=='G'&&t!=='K';

function apply(pos,mv){
  const n=clone(pos),o=pos.turn;
  if(mv.drop){n.b[idx(mv.to[0],mv.to[1])]={t:mv.drop,p:false,o};n.h[o][mv.drop]--;if(!n.h[o][mv.drop])delete n.h[o][mv.drop];}
  else{
    const fi=idx(mv.from[0],mv.from[1]),ti=idx(mv.to[0],mv.to[1]),pc=n.b[fi],cap=n.b[ti];
    if(cap)n.h[o][cap.t]=(n.h[o][cap.t]||0)+1;
    n.b[ti]={t:pc.t,p:pc.p||!!mv.promote,o};n.b[fi]=null;
  }
  n.turn=1-o;return n;
}
function pseudo(pos){
  const o=pos.turn,ms=[];
  for(let f=1;f<=9;f++)for(let r=1;r<=9;r++){const pc=pos.b[idx(f,r)];if(!pc||pc.o!==o)continue;
    for(const [tf,tr] of reach(pos,f,r)){const t=pos.b[idx(tf,tr)];if(t&&t.o===o)continue;
      const zone=!pc.p&&canProm(pc.t)&&(inZone(o,r)||inZone(o,tr));
      if(!(!pc.p&&mustPromote(pc.t,o,tr)))ms.push({from:[f,r],to:[tf,tr],promote:false});
      if(zone)ms.push({from:[f,r],to:[tf,tr],promote:true});}}
  for(const t of Object.keys(pos.h[o])){if(!pos.h[o][t])continue;
    for(let f=1;f<=9;f++){
      if(t==='P'){let dbl=false;for(let r=1;r<=9;r++){const pc=pos.b[idx(f,r)];if(pc&&pc.o===o&&pc.t==='P'&&!pc.p)dbl=true;}if(dbl)continue;}
      for(let r=1;r<=9;r++){if(pos.b[idx(f,r)]||mustPromote(t,o,r))continue;ms.push({drop:t,to:[f,r]});}}}
  return ms;
}
function legal(pos,noUchifu){
  const o=pos.turn;
  return pseudo(pos).filter(mv=>{
    const n=apply(pos,mv);if(inCheck(n,o))return false;
    if(!noUchifu&&mv.drop==='P'&&inCheck(n,1-o)&&legal(n,true).length===0)return false;
    return true;});
}
const same=(a,b)=>a&&b&&a[0]===b[0]&&a[1]===b[1];
function findLegal(pos,mv){return legal(pos).find(m=>same(m.to,mv.to)&&(mv.drop?m.drop===mv.drop:same(m.from,mv.from)&&m.promote===!!mv.promote));}

function parseUSI(s){
  const R=c=>c.charCodeAt(0)-96;
  if(s[1]==='*')return {drop:s[0],to:[+s[2],R(s[3])]};
  return {from:[+s[0],R(s[1])],to:[+s[2],R(s[3])],promote:s[4]==='+'};
}
function toUSI(m){const c=r=>String.fromCharCode(96+r);
  return m.drop?m.drop+'*'+m.to[0]+c(m.to[1]):''+m.from[0]+c(m.from[1])+m.to[0]+c(m.to[1])+(m.promote?'+':'');}

function pname(pc){return pc.p?PNAME[pc.t]:NAME[pc.t];}
function notation(pos,mv,prevTo){
  const o=pos.turn,mark=o===0?'▲':'△';
  let s=mark+(same(mv.to,prevTo)?'同':ZEN[mv.to[0]]+KAN[mv.to[1]]);
  const all=legal(pos);
  if(mv.drop){
    s+=NAME[mv.drop];
    // 打: if a board piece of same kind could move there
    if(all.some(m=>!m.drop&&same(m.to,mv.to)&&(()=>{const p=pos.b[idx(m.from[0],m.from[1])];return p.t===mv.drop&&!p.p;})()))s+='打';
    return s;
  }
  const pc=pos.b[idx(mv.from[0],mv.from[1])];s+=pname(pc);
  const others=[];
  for(const m of all){if(m.drop||!same(m.to,mv.to)||same(m.from,mv.from))continue;
    const p=pos.b[idx(m.from[0],m.from[1])];if(p.t===pc.t&&p.p===pc.p&&!others.some(x=>same(x,m.from)))others.push(m.from);}
  if(others.length){
    const sg=o===0?1:-1;
    const mot=fr=>{const dy=(mv.to[1]-fr[1])*sg;return dy<0?'上':dy>0?'引':'寄';};
    const me=mot(mv.from),grp=others.filter(fr=>mot(fr)===me);
    if(!grp.length)s+=me;
    else{
      // x position from mover's own view: smaller "right" coordinate = 右
      const rx=fr=>fr[0]*sg; // sente: smaller file is right
      const goldish=pc.p&&pc.t!=='B'&&pc.t!=='R'||pc.t==='G'||pc.t==='S';
      if(goldish&&mv.from[0]===mv.to[0]&&me==='上')s+='直';
      else if(grp.every(fr=>rx(mv.from)<rx(fr)))s+='右';
      else if(grp.every(fr=>rx(mv.from)>rx(fr)))s+='左';
      else s+=(rx(mv.from)<Math.min(...grp.map(rx))?'右':'左')+me;
      if(others.length>grp.length&&s.slice(-1)!==me&&!s.endsWith('直')){/* 左右 suffices */}
    }
  }
  const zone=!pc.p&&canProm(pc.t)&&(inZone(o,mv.from[1])||inZone(o,mv.to[1]));
  if(mv.promote)s+='成';else if(zone&&!mustPromote(pc.t,o,mv.to[1]))s+='不成';
  return s;
}
function toSFEN(pos,ply){const C={P:'p',L:'l',N:'n',S:'s',G:'g',B:'b',R:'r',K:'k'};const rows=[];
  for(let r=1;r<=9;r++){let s='',e=0;for(let f=9;f>=1;f--){const p=pos.b[idx(f,r)];if(!p){e++;continue;}if(e){s+=e;e=0;}let c=C[p.t];if(p.o===0)c=c.toUpperCase();s+=(p.p?'+':'')+c;}if(e)s+=e;rows.push(s);}
  let h='';for(const o of [0,1])for(const t of ['R','B','G','S','N','L','P']){const n=pos.h[o][t];if(n)h+=(n>1?n:'')+(o===0?t:t.toLowerCase());}
  return 'sfen '+rows.join('/')+' '+(pos.turn?'w':'b')+' '+(h||'-')+' '+(ply+1);}


/* ---------- additions for the engine bridge ---------- */
const FROM_SFEN={p:'P',l:'L',n:'N',s:'S',g:'G',b:'B',r:'R',k:'K'};
const STARTPOS_SFEN='lnsgkgsnl/1r5b1/ppppppppp/9/9/9/PPPPPPPPP/1B5R1/LNSGKGSNL b - 1';

// "sfen ..." or bare sfen -> {pos, ply} (ply = moves already played)
function parseSFEN(str){
  const t=str.trim().replace(/^position\s+/,'').replace(/^sfen\s+/,'').split(/\s+/);
  if(t[0]==='startpos')return {pos:initPos(),ply:0};
  const [board,turn,hand,num]=t;
  const rows=board.split('/');if(rows.length!==9)throw new Error('SFENの盤面が9段ではありません: '+board);
  const b=Array(81).fill(null);
  rows.forEach((row,ri)=>{let f=9,prom=false;
    for(const ch of row){
      if(ch==='+'){prom=true;continue;}
      if(/\d/.test(ch)){f-=+ch;continue;}
      const t=FROM_SFEN[ch.toLowerCase()];if(!t)throw new Error('SFENの駒が不明です: '+ch);
      b[idx(f,ri+1)]={t,p:prom,o:ch===ch.toUpperCase()?0:1};prom=false;f--;}
    if(f!==0)throw new Error('SFENの段の長さが不正です: '+row);});
  const h=[{},{}];
  if(hand&&hand!=='-'){let n='';
    for(const ch of hand){if(/\d/.test(ch)){n+=ch;continue;}
      const t=FROM_SFEN[ch.toLowerCase()],o=ch===ch.toUpperCase()?0:1;h[o][t]=(h[o][t]||0)+(n?+n:1);n='';}}
  return {pos:{b,h,turn:turn==='w'?1:0},ply:num?Math.max(0,+num-1):0};
}
function isStartpos(pos){return toSFEN(pos,0)==='sfen '+STARTPOS_SFEN;}

// ---- Japanese kifu text -> moves ----
const KANJI_NUM={'一':1,'二':2,'三':3,'四':4,'五':5,'六':6,'七':7,'八':8,'九':9};
function normJa(s){
  return s.replace(/[０-９]/g,c=>String.fromCharCode(c.charCodeAt(0)-0xFEE0))
    .replace(/[一二三四五六七八九]/g,c=>KANJI_NUM[c])
    .replace(/[▲△☗☖▽\s　]/g,'')
    .replace(/王/g,'玉').replace(/竜/g,'龍').replace(/全/g,'成銀').replace(/圭/g,'成桂').replace(/杏/g,'成香');
}
const STOP_WORDS=/投了|中断|千日手|持将棋|詰み|反則|切れ負け|入玉/;
// Accepts lines like "1 ▲７六歩", "▲7六歩 △3四歩", KIF "   1 ７六歩(77)   ( 0:00/00:00:00)"
function parseKifuText(text,start){
  let pos=start?start.pos:initPos();const moves=[];let prevTo=null;
  const body=text.split(/\r?\n/).filter(l=>!/^\s*[#*&]/.test(l)&&!/^\s*\S+：/.test(l)&&!/^手数/.test(l.trim()));
  const tokens=[];
  for(const raw of body){
    const line=raw.replace(/同[\s　]+/g,'同');
    const kif=line.match(/^\s*\d+\s+(\S+?)(\((\d)(\d)\))?\s*(\(|$)/);
    if(kif&&!/[▲△☗☖]/.test(line)){tokens.push({t:kif[1],from:kif[3]?[+kif[3],+kif[4]]:null});continue;}
    for(const m of line.matchAll(/[▲△☗☖▽]\s*([^\s▲△☗☖▽]+)/g))tokens.push({t:m[1].replace(/\((\d)(\d)\)$/,''),from:(m[1].match(/\((\d)(\d)\)$/)||[]).slice(1).map(Number)});
  }
  for(const tok of tokens){
    if(STOP_WORDS.test(tok.t))break;
    const all=legal(pos);
    let cand=[];
    if(tok.from&&tok.from.length===2){
      const want=normJa(tok.t).replace(/[打右左上引寄直]/g,'');
      cand=all.filter(m=>!m.drop&&m.from[0]===tok.from[0]&&m.from[1]===tok.from[1]&&normJa(notation(pos,m,prevTo)).replace(/[右左上引寄直▲△]/g,'').replace(/不成$/,'')===want.replace(/不成$/,''));
    }else{
      const want=normJa(tok.t);
      cand=all.filter(m=>normJa(notation(pos,m,prevTo))===want);
      if(!cand.length)cand=all.filter(m=>normJa(notation(pos,m,prevTo)).replace(/不成$/,'')===want.replace(/不成$/,''));
      if(!cand.length){const loose=w=>w.replace(/[打右左上引寄直]/g,'').replace(/不成$/,'');
        cand=all.filter(m=>loose(normJa(notation(pos,m,prevTo)))===loose(want));}
    }
    if(cand.length!==1)throw new Error(`${moves.length+1}手目「${tok.t}」を${cand.length?'一意に特定できません':'合法手として読めません'}`);
    moves.push(cand[0]);prevTo=cand[0].to;pos=apply(pos,cand[0]);
  }
  return moves;
}

// ---- KIF output ----
const KIF_PIECE={P:'歩',L:'香',N:'桂',S:'銀',G:'金',B:'角',R:'飛',K:'玉'};
function kifMove(pos,mv,prevTo){
  const to=same(mv.to,prevTo)?'同　':ZEN[mv.to[0]]+KAN[mv.to[1]];
  if(mv.drop)return to+KIF_PIECE[mv.drop]+'打';
  const pc=pos.b[idx(mv.from[0],mv.from[1])];
  return to+(pc.p?PNAME[pc.t]:KIF_PIECE[pc.t])+(mv.promote?'成':'')+`(${mv.from[0]}${mv.from[1]})`;
}
const KAN_COUNT=['','','二','三','四','五','六','七','八','九','十','十一','十二','十三','十四','十五','十六','十七','十八'];
function bod(pos){
  const handStr=o=>{const s=HAND_ORDER.filter(t=>pos.h[o][t]).map(t=>KIF_PIECE[t]+(KAN_COUNT[pos.h[o][t]]||'')).join('　');return s?s+'　':'なし';};
  const PB={P:'歩',L:'香',N:'桂',S:'銀',G:'金',B:'角',R:'飛',K:'玉'},PP={P:'と',L:'杏',N:'圭',S:'全',B:'馬',R:'龍'};
  const lines=['後手の持駒：'+handStr(1),'  ９ ８ ７ ６ ５ ４ ３ ２ １','+---------------------------+'];
  for(let r=1;r<=9;r++){let l='|';for(let f=9;f>=1;f--){const p=pos.b[idx(f,r)];l+=p?(p.o?'v':' ')+(p.p?PP[p.t]:PB[p.t]):' ・';}lines.push(l+'|'+KAN[r]);}
  lines.push('+---------------------------+','先手の持駒：'+handStr(0));
  return lines.join('\n');
}
// entries: [{move, comment?}] ; start: {pos, ply}
function writeKIF(start,entries,meta={}){
  const d=new Date(),pad=n=>String(n).padStart(2,'0');
  const out=['#KIF version=2.0 encoding=UTF-8',`開始日時：${d.getFullYear()}/${pad(d.getMonth()+1)}/${pad(d.getDate())}`];
  if(isStartpos(start.pos)&&start.ply===0)out.push('手合割：平手');else{out.push(bod(start.pos));if(start.ply)out.push('手数＝'+start.ply);if(start.pos.turn===1)out.push('後手番');}
  out.push('先手：'+(meta.sente||''),'後手：'+(meta.gote||''));
  if(meta.title)out.push('棋戦：'+meta.title);
  if(meta.headComment)for(const l of String(meta.headComment).split('\n'))out.push('*'+l);
  out.push('手数----指手---------消費時間--');
  let pos=start.pos,prevTo=null;
  entries.forEach((e,i)=>{
    const n=start.ply+i+1;out.push(String(n).padStart(4)+' '+kifMove(pos,e.move,prevTo).padEnd(12,' ')+'( 0:00/00:00:00)');
    if(e.comment)for(const l of String(e.comment).split('\n'))out.push('*'+l);
    prevTo=e.move.to;pos=apply(pos,e.move);});
  return out.join('\n')+'\n';
}

module.exports={initPos,apply,legal,findLegal,parseUSI,toUSI,notation,inCheck,toSFEN,parseSFEN,isStartpos,parseKifuText,writeKIF,kifMove,STARTPOS_SFEN,idx,NAME,PNAME,KAN,ZEN};
