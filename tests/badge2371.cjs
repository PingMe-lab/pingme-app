const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');
const html=fs.readFileSync('index.html','utf8'),src=html.match(/    function updateAppBadgeCount\(\) \{[^]*?\n    \}/)[0];
const count={},history={},state={contacts:[{unread:3}],groups:[{unread:2}],callRecords:[{unread:true,id:'a'}]};
let totals=[];const ctx={document:{},state,byId:id=>id==='message-count'?count:history,navigator:{},badgeToWorker:d=>totals.push(d.total),account:{}};
vm.runInNewContext(src,ctx)
ctx.updateAppBadgeCount();assert.equal(count.textContent,'5');
state.contacts[0].unread=0;ctx.updateAppBadgeCount();assert.equal(count.textContent,'2');
state.groups[0].unread=0;ctx.updateAppBadgeCount();assert(count.hidden);assert(history.textContent.includes('1'));
state.callRecords[0].unread=false;ctx.updateAppBadgeCount();assert.deepEqual(totals,[6,3,1,0]);console.log('PASS DM + group + missed',totals)
