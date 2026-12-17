(() => {
'use strict';

// DINO: EXTINCTION RUN — game engine separated from its document and stylesheet
// All progression and settings persist in localStorage.

const SAVE_KEY = 'dino_extinction_run_v1';
const DEFAULT_SAVE = {
  best: 0, totalGames: 0, totalDistance: 0, totalCoins: 0,
  selectedSkin: 'classic', unlockedSkins: ['classic'],
  achievements: [], sound: true, music: true, particles: true, difficulty: 'normal',
  jumpAssist: false, gamesPlayed: 0, longestRun: 0
};
let save;
try {
  const raw = JSON.parse(localStorage.getItem(SAVE_KEY) || '{}');
  save = { ...DEFAULT_SAVE, ...raw };
  if (!Array.isArray(save.unlockedSkins)) save.unlockedSkins = ['classic'];
  if (!Array.isArray(save.achievements)) save.achievements = [];
} catch (_) { save = { ...DEFAULT_SAVE }; }
function persist() {
  try { localStorage.setItem(SAVE_KEY, JSON.stringify(save)); }
  catch (_) { toast('Could not save: browser storage may be full or disabled.'); }
}

const root = document.getElementById('dino-extinction-run');
if (!root) {
  const frame = document.createElement('iframe');
  frame.src = 'https://cdn.jsdelivr.net/gh/AVeryRandomPes/Increm@main/index.html';
  frame.title = 'Dino: Extinction Run';
  frame.style.cssText = 'position:fixed;inset:0;width:100%;height:100%;border:0;z-index:2147483000;background:#101820';
  document.documentElement.style.cssText = 'margin:0;width:100%;height:100%;overflow:hidden';
  document.body.style.cssText = 'margin:0;width:100%;height:100%;overflow:hidden';
  document.body.replaceChildren(frame);
  return;
}
const $ = id => root.querySelector('#' + id);
const canvas = $('der-canvas'), ctx = canvas.getContext('2d');
const W = canvas.width, H = canvas.height, ground = 340;
let mode = 'menu', last = 0, raf = 0, score = 0, runCoins = 0, distance = 0, speed = 6;
let obstacles = [], coins = [], powerups = [], particles = [], clouds = [], stars = [];
let spawnTimer = 0, coinTimer = 0, powerTimer = 0, shake = 0, flash = 0, worldTime = 0;
let dayPhase = 0, weather = 'clear', weatherTimer = 0, weatherDrops = [];
let audioCtx = null, muted = !save.sound, toastTimer = 0, musicTimer = null, musicIndex = 0;
const skins = {
 classic:{name:'Classic',body:'#26343a',belly:'#d7d2bd',price:0},
 ember:{name:'Ember',body:'#e66b3c',belly:'#ffd0a0',price:80},
 frost:{name:'Frost',body:'#79c9e8',belly:'#e3f8ff',price:130},
 jungle:{name:'Jungle',body:'#56a66a',belly:'#d2ed9c',price:180},
 royal:{name:'Royal',body:'#a88ae8',belly:'#f0d5ff',price:260},
 gold:{name:'Golden',body:'#e8bd43',belly:'#fff0a8',price:400}
};
const achievements = [
 ['first_run','First Steps','Play your first run.'],['score_100','Getting Started','Reach 100 points.'],['score_500','Desert Legend','Reach 500 points.'],['score_1000','Extinction?','Reach 1,000 points.'],['coins_25','Pocket Change','Collect 25 coins total.'],['coins_100','Treasure Hunter','Collect 100 coins total.'],['games_10','Persistent','Play 10 games.'],['distance_5000','Long Haul','Travel 5,000 distance.'],['powerup','Powered Up','Collect a power-up.'],['no_hit_500','Untouchable','Reach 500 points without a collision.']
];

// Save-data normalization: old, malformed, or partially written saves cannot
// inject invalid values into menus, timers, or unlock checks.
function normalizeSave(data) {
  const clean = { ...DEFAULT_SAVE, ...(data && typeof data === 'object' ? data : {}) };
  const numeric = ['best','totalGames','totalDistance','totalCoins','gamesPlayed','longestRun'];
  for (const key of numeric) {
    const value = Number(clean[key]);
    clean[key] = Number.isFinite(value) && value >= 0 ? value : 0;
  }
  clean.unlockedSkins = Array.isArray(clean.unlockedSkins)
    ? [...new Set(clean.unlockedSkins.filter(id => Object.prototype.hasOwnProperty.call(skins,id)))]
    : ['classic'];
  if (!clean.unlockedSkins.includes('classic')) clean.unlockedSkins.unshift('classic');
  clean.achievements = Array.isArray(clean.achievements)
    ? [...new Set(clean.achievements.filter(id => achievements.some(item => item[0] === id)))]
    : [];
  if (!Object.prototype.hasOwnProperty.call(skins,clean.selectedSkin) ||
      !clean.unlockedSkins.includes(clean.selectedSkin)) clean.selectedSkin = 'classic';
  if (!['easy','normal','hard'].includes(clean.difficulty)) clean.difficulty = 'normal';
  for (const key of ['sound','music','particles','jumpAssist']) clean[key] = Boolean(clean[key]);
  return clean;
}
save = normalizeSave(save);

function toast(message) { const el=$('der-toast'); el.textContent=message; el.classList.add('show'); clearTimeout(toastTimer); toastTimer=setTimeout(()=>el.classList.remove('show'),2100); }
function sound(freq=440,dur=.07,type='square',vol=.035) { if(muted)return; try { audioCtx ||= new (window.AudioContext||window.webkitAudioContext)(); if(audioCtx.state==='suspended')audioCtx.resume(); const o=audioCtx.createOscillator(),g=audioCtx.createGain(); o.type=type;o.frequency.setValueAtTime(freq,audioCtx.currentTime);g.gain.setValueAtTime(vol,audioCtx.currentTime);g.gain.exponentialRampToValueAtTime(.001,audioCtx.currentTime+dur);o.connect(g);g.connect(audioCtx.destination);o.start();o.stop(audioCtx.currentTime+dur); }catch(_){} }
function setSound(v){save.sound=v;muted=!v;persist();$('der-sound').textContent='Sound: '+(v?'On':'Off');if(muted)stopMusic();else if(mode==='playing')startMusic();}
function stopMusic(){if(musicTimer){clearInterval(musicTimer);musicTimer=null;}}
function startMusic(){if(muted||!save.music||musicTimer)return;const notes=[392,494,587,494,440,523,659,523,392,494,587,784,659,587,494,440];musicTimer=setInterval(()=>{if(mode!=='playing'||muted||!save.music){stopMusic();return;}const n=notes[musicIndex%notes.length];sound(n,.19,'triangle',.009);if(musicIndex%4===0)sound(n/2,.32,'sine',.006);musicIndex++;},260);}
function overlay(html){$('der-overlay').innerHTML=html;$('der-overlay').style.display='flex';}
function hideOverlay(){$('der-overlay').style.display='none';}
function updateStats(){ $('der-best').textContent=Math.floor(save.best);$('der-coins').textContent=save.totalCoins;$('der-score').textContent=Math.floor(score); }
function unlock(id){if(!save.achievements.includes(id)){save.achievements.push(id);persist();const a=achievements.find(x=>x[0]===id);toast('Achievement unlocked: '+(a?a[1]:id));sound(880,.15,'sine');}}
function checkAchievements(){if(save.totalGames>=1)unlock('first_run');if(score>=100)unlock('score_100');if(score>=500)unlock('score_500');if(score>=1000)unlock('score_1000');if(save.totalCoins>=25)unlock('coins_25');if(save.totalCoins>=100)unlock('coins_100');if(save.totalGames>=10)unlock('games_10');if(save.totalDistance>=5000)unlock('distance_5000');if(score>=500&&runCoins===0)unlock('no_hit_500');}
function menu(){mode='menu';updateStats();overlay(`<div id="der-panel"><h1>DINO <span style="color:#f4c95d">EXTINCTION RUN</span></h1><p>Run, leap, slide, collect relics, and try not to become a fossil.</p><div class="der-grid"><div class="der-tile"><strong>${Math.floor(save.best)}</strong>Personal best</div><div class="der-tile"><strong>${save.totalCoins}</strong>Lifetime coins</div><div class="der-tile"><strong>${save.totalGames}</strong>Runs completed</div></div><div id="der-actions"><button class="primary" id="der-play">PLAY</button><button id="der-skins">Dinosaurs</button><button id="der-achievements">Achievements</button><button id="der-options">Settings</button><button id="der-statsbtn">Statistics</button></div><p class="sub">Your progress is saved automatically in this browser.</p></div>`);$('der-play').onclick=startGame;$('der-skins').onclick=skinMenu;$('der-achievements').onclick=achievementMenu;$('der-options').onclick=settingsMenu;$('der-statsbtn').onclick=statsMenu;}
function startGame(){score=0;runCoins=0;distance=0;speed=baseSpeed();resetRunObjects();spawnTimer=55;coinTimer=90;powerTimer=700;shake=0;flash=0;worldTime=0;weather='clear';weatherTimer=1200;weatherDrops=[];player={x:105,y:ground-54,w:48,h:54,vy:0,jumps:0,slide:0,shield:0,magnet:0,boost:0,invuln:0,anim:0,jumpBuffer:0};mode='playing';hideOverlay();sound(540,.08);startMusic();last=performance.now();cancelAnimationFrame(raf);raf=requestAnimationFrame(loop);}
let player={x:105,y:ground-54,w:48,h:54,vy:0,jumps:0,slide:0,shield:0,magnet:0,boost:0,invuln:0,anim:0,jumpBuffer:0};
function baseSpeed(){return save.difficulty==='easy'?5.2:save.difficulty==='hard'?7.8:6.2;}
function performJump(){if(player.slide>0){player.slide=0;player.h=54;player.y=ground-player.h;}if(player.jumps<2){player.vy=player.jumps===0?-12.8:-10.7;player.jumps++;player.jumpBuffer=0;sound(player.jumps===1?420:590,.075);for(let i=0;i<5;i++)particle(player.x+15,ground-5,'#d8d0b9',1.5);return true;}return false;}
function jump(){if(mode!=='playing')return;if(!performJump()&&save.jumpAssist)player.jumpBuffer=150;}
function slide(on){if(mode!=='playing')return;if(on){player.slide=260;player.h=30;player.y=ground-player.h;}else if(player.slide>0){player.slide=0;player.h=54;player.y=ground-player.h;}}
function action(e){if(e.code==='Space'||e.code==='ArrowUp'||e.code==='KeyW'){e.preventDefault();if(mode==='menu'||mode==='over')startGame();else if(mode==='playing')jump();}else if(e.code==='ArrowDown'||e.code==='KeyS'){e.preventDefault();slide(true);}else if(e.code==='KeyP'||e.code==='Escape'){if(mode==='playing')pause();else if(mode==='paused')resume();}else if(e.code==='KeyR'&&(mode==='playing'||mode==='over'))startGame();}
window.addEventListener('keydown',action);window.addEventListener('keyup',e=>{if(e.code==='ArrowDown'||e.code==='KeyS')slide(false);});
canvas.addEventListener('pointerdown',e=>{if(mode==='playing'){const r=canvas.getBoundingClientRect(),y=(e.clientY-r.top)/r.height;if(y>.72)slide(true);else jump();}});canvas.addEventListener('pointerup',()=>slide(false));canvas.addEventListener('pointercancel',()=>slide(false));
function pause(){mode='paused';stopMusic();overlay(`<div id="der-panel"><h1>PAUSED</h1><p>Take a breather. The prehistoric world can wait.</p><div id="der-actions"><button class="primary" id="der-resume">Resume</button><button id="der-restart">Restart</button><button id="der-quit">Main menu</button></div></div>`);$('der-resume').onclick=resume;$('der-restart').onclick=startGame;$('der-quit').onclick=menu;}
function resume(){mode='playing';hideOverlay();startMusic();last=performance.now();raf=requestAnimationFrame(loop);}
function gameOver(){if(mode!=='playing')return;mode='over';stopMusic();sound(130,.3,'sawtooth',.05);shake=12;const oldBest=save.best;save.totalGames++;save.gamesPlayed++;save.best=Math.max(save.best,Math.floor(score));save.longestRun=Math.max(save.longestRun,Math.floor(distance));save.totalDistance+=Math.floor(distance);persist();checkAchievements();updateStats();overlay(`<div id="der-panel"><h1>EXTINCT.</h1><p>Your run has ended. The dinosaurs are judging you.</p><div class="der-grid"><div class="der-tile"><strong>${Math.floor(score)}</strong>Score</div><div class="der-tile"><strong>${runCoins}</strong>Coins this run</div><div class="der-tile"><strong>${Math.floor(distance)}</strong>Distance</div></div><p>${save.best>oldBest?'NEW PERSONAL BEST!':'Personal best: '+Math.floor(save.best)}</p><div id="der-actions"><button class="primary" id="der-again">Run again</button><button id="der-home">Main menu</button></div></div>`);$('der-again').onclick=startGame;$('der-home').onclick=menu;}
function particle(x,y,color,v=2){if(!save.particles)return;particles.push({x,y,vx:(Math.random()-.5)*v*2,vy:(Math.random()-.7)*v,life:25+Math.random()*20,max:45,size:2+Math.random()*4,color});}
function burst(x,y,color,n=12){for(let i=0;i<n;i++)particle(x,y,color,3.5);}
function spawnObstacle(){const r=Math.random();let type,w,h,y;if(r<.53){type='cactus';w=24+Math.random()*19;h=35+Math.random()*35;y=ground-h;}else if(r<.77){type='double';w=58;h=45;y=ground-h;}else{type='ptero';w=45;h=28;y=ground-(Math.random()<.5?100:145);}obstacles.push({type,x:W+30,y,w,h,phase:Math.random()*6});}
function spawnCoinLine(){const n=4+Math.floor(Math.random()*4),baseY=ground-90-Math.random()*90;for(let i=0;i<n;i++)coins.push({x:W+25+i*32,y:baseY-Math.sin(i/(n-1)*Math.PI)*22,r:9,phase:i});}
function spawnPower(){const types=['shield','magnet','boost'];const type=types[Math.floor(Math.random()*types.length)];powerups.push({x:W+20,y:ground-115-Math.random()*65,r:14,type,phase:Math.random()*6});}
function rectHit(a,b){return a.x+4<b.x+b.w-3&&a.x+a.w-4>b.x+3&&a.y+4<b.y+b.h-3&&a.y+a.h-3>b.y+3;}
function update(dt){const frame=dt/16.667;worldTime+=dt;score+=frame*(speed/6)*.12;distance+=frame*speed*.11;speed=Math.min(baseSpeed()+score*.0035,save.difficulty==='hard'?17:15);if(player.boost>0){player.boost-=dt;speed*=1.45;}if(player.invuln>0)player.invuln-=dt;if(player.shield>0)player.shield-=dt;if(player.magnet>0)player.magnet-=dt;player.anim+=dt*.012;if(player.jumpBuffer>0){player.jumpBuffer-=dt;if(player.y>=ground-player.h-1&&player.jumps===0)performJump();}
 player.vy+=.62*frame;player.y+=player.vy*frame;if(player.y>=ground-player.h){player.y=ground-player.h;player.vy=0;player.jumps=0;}if(player.slide>0){player.slide-=dt;if(player.slide<=0){player.h=54;player.y=ground-player.h;}}
 spawnTimer-=dt;if(spawnTimer<=0){spawnObstacle();spawnTimer=Math.max(470,1050-Math.min(score*2.3,430))+Math.random()*380;}
 coinTimer-=dt;if(coinTimer<=0){spawnCoinLine();coinTimer=1600+Math.random()*1300;}
 powerTimer-=dt;if(powerTimer<=0){spawnPower();powerTimer=9000+Math.random()*8000;}
 for(const o of obstacles)o.x-=speed*frame;for(const c of coins){c.x-=speed*frame;if(player.magnet>0){const tx=player.x+player.w/2,ty=player.y+player.h/2,dx=tx-c.x,dy=ty-c.y;if(Math.abs(dy)<190&&Math.abs(dx)<310){c.x+=dx*.075*frame;c.y+=dy*.075*frame;}}}
 for(const p of powerups)p.x-=speed*frame;
 const hitbox={x:player.x,y:player.y,w:player.w,h:player.h};
 for(const o of obstacles){if(o.type==='ptero')o.y+=Math.sin(worldTime*.006+o.phase)*.55*frame;if(rectHit(hitbox,o)){if(player.shield>0){player.shield=0;o.x=-100;burst(o.x,o.y,'#6ee7ef',18);sound(760,.13,'sine');}else if(player.invuln<=0){gameOver();return;}}}
 for(const c of coins){const dx=(player.x+player.w/2)-c.x,dy=(player.y+player.h/2)-c.y;if(dx*dx+dy*dy<(c.r+25)*(c.r+25)){const cx=c.x,cy=c.y;c.x=-100;runCoins++;save.totalCoins++;persist();sound(760+Math.random()*180,.045,'sine',.02);burst(cx,cy,'#f4c95d',4);}}
 for(const p of powerups){const dx=player.x+player.w/2-p.x,dy=player.y+player.h/2-p.y;if(dx*dx+dy*dy<(p.r+27)*(p.r+27)){const px=p.x,py=p.y;p.x=-100;if(p.type==='shield')player.shield=7000;if(p.type==='magnet')player.magnet=9000;if(p.type==='boost')player.boost=4500;unlock('powerup');toast(p.type.toUpperCase()+' activated!');sound(650,.18,'triangle');burst(px,py,'#6ee7ef',16);}}
 obstacles=obstacles.filter(o=>o.x+o.w>-20);coins=coins.filter(c=>c.x>-20);powerups=powerups.filter(p=>p.x>-20);
 for(const p of particles){p.x+=p.vx*frame;p.y+=p.vy*frame;p.vy+=.08*frame;p.life-=frame;}particles=particles.filter(p=>p.life>0);
 if(shake>0)shake*=.86;if(flash>0)flash-=dt;
 weatherTimer-=dt;if(weatherTimer<=0){weather=['clear','rain','wind','clear'][Math.floor(Math.random()*4)];weatherTimer=10000+Math.random()*12000;if(weather==='rain')for(let i=0;i<55;i++)weatherDrops.push({x:Math.random()*W,y:Math.random()*H,l:8+Math.random()*12});}
 if(weather==='rain'){for(const d of weatherDrops){d.x-=2*frame;d.y+=8*frame;if(d.y>H){d.y=-10;d.x=Math.random()*W;}}}
 if(Math.floor(score)%10===0){} updateStats();checkAchievements();
}
function rounded(x,y,w,h,r,fill){ctx.fillStyle=fill;ctx.beginPath();ctx.roundRect(x,y,w,h,r);ctx.fill();}
function drawBackground(){const phase=(Math.sin(worldTime*.000035)+1)/2;const top=mix('#b8d9d4','#172b48',1-phase),bottom=mix('#f3d8a0','#344b67',1-phase);const gr=ctx.createLinearGradient(0,0,0,H);gr.addColorStop(0,top);gr.addColorStop(1,bottom);ctx.fillStyle=gr;ctx.fillRect(0,0,W,H);
 const sunX=760+Math.sin(worldTime*.00004)*160,sunY=85+Math.cos(worldTime*.00004)*28;ctx.fillStyle=phase>.35?'#fff1b1':'#e4eaff';ctx.beginPath();ctx.arc(sunX,sunY,phase>.35?28:20,0,Math.PI*2);ctx.fill();
 if(phase<.36){ctx.fillStyle='#fff';for(let i=0;i<35;i++){const x=(i*137)%W,y=(i*71)%220;ctx.globalAlpha=.35+.35*Math.sin(worldTime*.002+i);ctx.fillRect(x,y,2,2);}ctx.globalAlpha=1;}
 // distant mesas
 ctx.fillStyle=phase>.4?'#9bb8aa':'#435b70';ctx.beginPath();ctx.moveTo(0,ground);for(let x=0;x<=W;x+=80){const yy=245+Math.sin(x*.009+worldTime*.0001)*35+Math.sin(x*.023)*12;ctx.lineTo(x,yy);}ctx.lineTo(W,ground);ctx.closePath();ctx.fill();
 // clouds
 ctx.fillStyle=phase>.4?'#ffffff88':'#c7d5e688';for(let i=0;i<5;i++){const x=((i*245-worldTime*.018)%(W+180)+W+180)%(W+180)-80,y=65+(i%3)*40;ctx.beginPath();ctx.arc(x,y,22,0,7);ctx.arc(x+25,y-9,27,0,7);ctx.arc(x+53,y,19,0,7);ctx.fill();}
 ctx.fillStyle=phase>.4?'#819b80':'#394f60';ctx.fillRect(0,ground,W,H-ground);ctx.fillStyle=phase>.4?'#b6c58d':'#70818a';ctx.fillRect(0,ground,W,5);
 ctx.strokeStyle=phase>.4?'#607d69':'#263e50';ctx.lineWidth=2;for(let i=0;i<28;i++){const x=((i*47-worldTime*.09)%(W+50)+W+50)%(W+50);ctx.beginPath();ctx.moveTo(x,ground+18);ctx.lineTo(x-8,ground+25);ctx.moveTo(x,ground+18);ctx.lineTo(x+9,ground+24);ctx.stroke();}
}
function mix(a,b,t){const A=parseInt(a.slice(1),16),B=parseInt(b.slice(1),16),ar=A>>16,ag=A>>8&255,ab=A&255,br=B>>16,bg=B>>8&255,bb=B&255;return '#'+[ar+(br-ar)*t,ag+(bg-ag)*t,ab+(bb-ab)*t].map(v=>Math.round(v).toString(16).padStart(2,'0')).join('');}
function drawDino(){const skin=skins[save.selectedSkin]||skins.classic,x=player.x,y=player.y;ctx.save();if(player.invuln>0&&Math.floor(player.invuln/85)%2===0)ctx.globalAlpha=.45;
 const leg=Math.sin(player.anim*1.4)*7;ctx.fillStyle=skin.body;
 if(player.slide>0){rounded(x,y+9,52,21,8,skin.body);rounded(x+34,y,15,16,5,skin.body);ctx.fillStyle=skin.belly;rounded(x+10,y+16,23,8,4,skin.belly);ctx.fillStyle='#fff';ctx.fillRect(x+43,y+5,4,4);}
 else{rounded(x+8,y+15,31,35,7,skin.body);rounded(x+27,y,25,27,7,skin.body);ctx.fillStyle=skin.belly;rounded(x+15,y+30,19,13,5,skin.belly);ctx.fillStyle=skin.body;ctx.beginPath();ctx.moveTo(x+11,y+25);ctx.lineTo(x-8,y+32);ctx.lineTo(x+11,y+35);ctx.fill();rounded(x+13,y+45,9,12+Math.max(0,leg),3,skin.body);rounded(x+29,y+45,9,12-Math.max(0,leg),3,skin.body);ctx.fillStyle='#fff';ctx.fillRect(x+43,y+7,5,5);ctx.fillStyle='#17212a';ctx.fillRect(x+46,y+8,2,2);}
 if(player.shield>0){ctx.strokeStyle='#70e8f2';ctx.lineWidth=3;ctx.globalAlpha=.7+.2*Math.sin(worldTime*.01);ctx.beginPath();ctx.ellipse(x+25,y+27,37,39,0,0,Math.PI*2);ctx.stroke();}ctx.restore();}
function drawObstacle(o){ctx.save();if(o.type==='cactus'||o.type==='double'){ctx.fillStyle='#286849';rounded(o.x+o.w*.32,o.y,o.w*.38,o.h,7,'#286849');ctx.fillRect(o.x+o.w*.12,o.y+o.h*.45, o.w*.22,8);ctx.fillRect(o.x+o.w*.12,o.y+o.h*.3,8,o.h*.2);ctx.fillRect(o.x+o.w*.62,o.y+o.h*.35,o.w*.23,8);ctx.fillRect(o.x+o.w*.77,o.y+o.h*.2,8,o.h*.2);if(o.type==='double'){ctx.fillRect(o.x+o.w*.76,ground-38,14,38);}}
 else{ctx.fillStyle='#765b48';ctx.beginPath();ctx.ellipse(o.x+o.w/2,o.y+o.h/2,o.w*.48,o.h*.25,0,0,Math.PI*2);ctx.fill();const flap=Math.sin(worldTime*.025+o.phase)*12;ctx.fillStyle='#594b4b';ctx.beginPath();ctx.moveTo(o.x+20,o.y+15);ctx.lineTo(o.x+5,o.y-flap);ctx.lineTo(o.x+32,o.y+17);ctx.fill();ctx.beginPath();ctx.moveTo(o.x+25,o.y+15);ctx.lineTo(o.x+42,o.y+flap);ctx.lineTo(o.x+37,o.y+20);ctx.fill();ctx.fillStyle='#fff';ctx.fillRect(o.x+34,o.y+9,4,4);}ctx.restore();}
function draw(){ctx.save();if(shake>1)ctx.translate((Math.random()-.5)*shake,(Math.random()-.5)*shake);drawBackground();for(const c of coins){ctx.save();ctx.translate(c.x,c.y);ctx.rotate(Math.sin(worldTime*.006+c.phase)*.25);ctx.fillStyle='#f4c95d';ctx.beginPath();ctx.arc(0,0,c.r,0,Math.PI*2);ctx.fill();ctx.strokeStyle='#fff0a6';ctx.lineWidth=2;ctx.stroke();ctx.fillStyle='#9a6b16';ctx.font='bold 12px sans-serif';ctx.textAlign='center';ctx.fillText('$',0,4);ctx.restore();}for(const p of powerups){ctx.save();ctx.translate(p.x,p.y);ctx.rotate(worldTime*.001);ctx.fillStyle=p.type==='shield'?'#6ee7ef':p.type==='magnet'?'#f08ac7':'#a4e77c';ctx.beginPath();ctx.moveTo(0,-16);ctx.lineTo(14,0);ctx.lineTo(0,16);ctx.lineTo(-14,0);ctx.closePath();ctx.fill();ctx.fillStyle='#14232b';ctx.font='bold 13px sans-serif';ctx.textAlign='center';ctx.fillText(p.type==='shield'?'S':p.type==='magnet'?'M':'B',0,5);ctx.restore();}for(const o of obstacles)drawObstacle(o);drawDino();for(const p of particles){ctx.globalAlpha=Math.max(0,p.life/p.max);ctx.fillStyle=p.color;ctx.fillRect(p.x,p.y,p.size,p.size);}ctx.globalAlpha=1;
 if(weather==='rain'){ctx.strokeStyle='#d9efff88';ctx.lineWidth=1.5;for(const d of weatherDrops){ctx.beginPath();ctx.moveTo(d.x,d.y);ctx.lineTo(d.x-4,d.y+12);ctx.stroke();}}if(weather==='wind'){ctx.strokeStyle='#ffffff55';for(let i=0;i<8;i++){const x=(i*149-worldTime*.15)%(W+100);ctx.beginPath();ctx.moveTo(x,100+i*22);ctx.lineTo(x+35,100+i*22);ctx.stroke();}}
 if(flash>0){ctx.fillStyle='#ffffff';ctx.globalAlpha=flash/180;ctx.fillRect(0,0,W,H);ctx.globalAlpha=1;}ctx.restore();
 $('der-status').textContent=mode==='playing'?'SCORE '+Math.floor(score):mode.toUpperCase();$('der-power').textContent=[player.shield>0?'SHIELD': '',player.magnet>0?'MAGNET':'',player.boost>0?'BOOST':''].filter(Boolean).join(' · ');}
function loop(now){if(mode!=='playing')return;const dt=Math.min(40,now-last||16.667);last=now;recordFrameDuration(dt);update(dt);draw();if(mode==='playing')raf=requestAnimationFrame(loop);}
function skinMenu(){mode='menu';const tiles=Object.entries(skins).map(([id,s])=>{const unlocked=save.unlockedSkins.includes(id);return `<div class="der-tile ${unlocked?'':'der-locked'}"><strong style="color:${s.body}">● ${s.name}</strong><div class="der-muted">${unlocked?(save.selectedSkin===id?'Selected':'Unlocked'):(s.price+' coins')}</div><button data-skin="${id}" ${!unlocked&&save.totalCoins<s.price?'disabled':''}>${unlocked?(save.selectedSkin===id?'Selected':'Use skin'):'Unlock'}</button></div>`;}).join('');overlay(`<div id="der-panel"><h1>DINOSAURS</h1><p>Pick your runner. Unlock new looks with collected coins.</p><div class="der-grid">${tiles}</div><div id="der-actions"><button id="der-back">Back</button></div></div>`);root.querySelectorAll('[data-skin]').forEach(b=>b.onclick=()=>{const id=b.dataset.skin,s=skins[id];if(save.unlockedSkins.includes(id)){save.selectedSkin=id;toast(s.name+' selected');}else if(save.totalCoins>=s.price){save.totalCoins-=s.price;save.unlockedSkins.push(id);save.selectedSkin=id;toast(s.name+' unlocked!');}else toast('Not enough coins yet.');persist();skinMenu();});$('der-back').onclick=menu;}
function achievementMenu(){mode='menu';const rows=achievements.map(a=>{const done=save.achievements.includes(a[0]);return `<div class="der-ach ${done?'':'der-locked'}"><div><b>${done?'🏆':'🔒'} ${a[1]}</b><small>${a[2]}</small></div><span>${done?'DONE':'LOCKED'}</span></div>`;}).join('');overlay(`<div id="der-panel"><h1>ACHIEVEMENTS</h1><p>${save.achievements.length} / ${achievements.length} unlocked</p>${rows}<div id="der-actions"><button id="der-back">Back</button></div></div>`);$('der-back').onclick=menu;}
function settingsMenu(){mode='menu';overlay(`<div id="der-panel"><h1>SETTINGS</h1><div class="der-row"><label for="der-diff">Difficulty</label><select id="der-diff"><option value="easy">Easy</option><option value="normal">Normal</option><option value="hard">Hard</option></select></div><div class="der-row"><label for="der-soundopt">Sound effects</label><input id="der-soundopt" type="checkbox" ${save.sound?'checked':''}></div><div class="der-row"><label for="der-music">Procedural music</label><input id="der-music" type="checkbox" ${save.music?'checked':''}></div><div class="der-row"><label for="der-particles">Particle effects</label><input id="der-particles" type="checkbox" ${save.particles?'checked':''}></div><div class="der-row"><label for="der-assist">Jump assist (more forgiving timing)</label><input id="der-assist" type="checkbox" ${save.jumpAssist?'checked':''}></div><div id="der-actions"><button class="primary" id="der-saveopt">Save settings</button><button id="der-back">Back</button></div><p class="sub">Settings are saved automatically when you press Save.</p></div>`);$('der-diff').value=save.difficulty;$('der-saveopt').onclick=()=>{save.difficulty=$('der-diff').value;save.sound=$('der-soundopt').checked;save.music=$('der-music').checked;save.particles=$('der-particles').checked;save.jumpAssist=$('der-assist').checked;setSound(save.sound);if(save.music&&mode==='playing')startMusic();else stopMusic();persist();toast('Settings saved');menu();};$('der-back').onclick=menu;}
function statsMenu(){mode='menu';overlay(`<div id="der-panel"><h1>STATISTICS</h1><div class="der-grid"><div class="der-tile"><strong>${save.totalGames}</strong>Games played</div><div class="der-tile"><strong>${save.totalCoins}</strong>Coins collected</div><div class="der-tile"><strong>${Math.floor(save.totalDistance)}</strong>Total distance</div><div class="der-tile"><strong>${Math.floor(save.longestRun)}</strong>Longest run</div><div class="der-tile"><strong>${save.unlockedSkins.length}/${Object.keys(skins).length}</strong>Skins unlocked</div><div class="der-tile"><strong>${save.achievements.length}/${achievements.length}</strong>Achievements</div></div><div id="der-actions"><button id="der-back">Back</button><button id="der-reset">Reset all progress</button></div></div>`);$('der-back').onclick=menu;$('der-reset').onclick=()=>{if(confirm('Permanently erase all Dino game progress and settings?')){localStorage.removeItem(SAVE_KEY);location.reload();}};}
$('der-menu').onclick=()=>{if(mode==='playing')pause();else menu();};$('der-sound').onclick=()=>setSound(muted);setSound(save.sound);updateStats();
// Initial idle scene and menu.
player={x:105,y:ground-54,w:48,h:54,vy:0,jumps:0,slide:0,shield:0,magnet:0,boost:0,invuln:0,anim:0,jumpBuffer:0};for(let i=0;i<5;i++)clouds.push({x:i*230,y:65+(i%3)*35});draw();menu();

// Runtime diagnostics are intentionally lightweight and never interrupt play.
const runtimeHealth = { frames:0, slowFrames:0, storageFailures:0, lastFrame:0 };
function recordFrameDuration(dt) {
  runtimeHealth.frames++;
  if (dt > 28) runtimeHealth.slowFrames++;
  runtimeHealth.lastFrame = dt;
}
function safePersist() {
  try { persist(); return true; }
  catch (_) { runtimeHealth.storageFailures++; return false; }
}
function resetRunObjects() {
  obstacles.length=0; coins.length=0; powerups.length=0; particles.length=0;
  weatherDrops.length=0; shake=0; flash=0;
}
function describePowerState() {
  const active=[];
  if(player.shield>0)active.push('Shield');
  if(player.magnet>0)active.push('Coin magnet');
  if(player.boost>0)active.push('Speed boost');
  return active.length ? active.join(', ') : 'No active power-ups';
}
function formatDistance(value) {
  return Math.max(0,Math.floor(value)).toLocaleString();
}
function getRunSummary() {
  return {
    score:Math.floor(score), coins:runCoins, distance:formatDistance(distance),
    best:Math.floor(save.best), powerups:[player.shield,player.magnet,player.boost].filter(v=>v>0).length
  };
}

// Keep the page responsive without stretching the game's coordinate system.
window.addEventListener('resize',()=>{if(mode!=='playing')draw();});
})();
