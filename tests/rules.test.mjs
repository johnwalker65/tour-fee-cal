// Firestore security-rules tests. Run with: npm run test:rules (needs Java for the emulator).
import { initializeTestEnvironment, assertSucceeds, assertFails } from '@firebase/rules-unit-testing';
import { readFileSync } from 'node:fs';
import { doc, setDoc, getDoc, getDocs, collection, deleteDoc, writeBatch } from 'firebase/firestore';

const env = await initializeTestEnvironment({
  projectId: 'demo-test',
  firestore: { rules: readFileSync(new URL('../firestore.rules', import.meta.url), 'utf8'), host: '127.0.0.1', port: 8085 }
});
const T = 'ABCD2345';
await env.withSecurityRulesDisabled(async c => {
  await setDoc(doc(c.firestore(), 'trips', T), { name: 'Seed', created: 1, ownerUid: 'owner' });
});
const owner = env.authenticatedContext('owner').firestore();
const bob = env.authenticatedContext('bob').firestore();
const anon = env.unauthenticatedContext().firestore();
let pass = 0, fail = 0;
async function t(name, p) { try { await p; pass++; console.log('PASS', name); } catch (e) { fail++; console.log('FAIL', name, '-', String(e.message).split('\n')[0].slice(0,100)); } }
const m = (extra={}) => ({ name: 'Tom', created: 1, role: '', bike: '', phone: '', fundPaid: 0, ...extra });
const e = (extra={}) => ({ desc: 'Fuel', amount: 100000, payer: 'm1', cat: 'Fuel', split: ['m1','m2'], date: '2026-12-16', ts: 1, ...extra });
const P = (db, ...p) => doc(db, 'trips', T, ...p);

// members
await t('member + by (string) allowed', assertSucceeds(setDoc(P(bob,'members','m1'), m({by:'bob'}))));
await t('member without by allowed (old clients)', assertSucceeds(setDoc(P(bob,'members','m2'), m())));
await t('member + by 128 chars allowed', assertSucceeds(setDoc(P(bob,'members','m3'), m({by:'x'.repeat(128)}))));
await t('member + by 129 chars rejected', assertFails(setDoc(P(bob,'members','m4'), m({by:'x'.repeat(129)}))));
await t('member + by number rejected', assertFails(setDoc(P(bob,'members','m5'), m({by:123}))));
await t('member payVia (settles through another member) allowed', assertSucceeds(setDoc(P(bob,'members','pv1'), m({by:'bob', payVia:'m1'}))));
await t('member payVia must be a string', assertFails(setDoc(P(bob,'members','pv2'), m({by:'bob', payVia:5}))));
await t('member payVia empty string rejected', assertFails(setDoc(P(bob,'members','pv3'), m({by:'bob', payVia:''}))));
await t('member payVia over 40 chars rejected', assertFails(setDoc(P(bob,'members','pv4'), m({by:'bob', payVia:'x'.repeat(41)}))));
await t('member + unknown field rejected', assertFails(setDoc(P(bob,'members','m6'), m({evil:1}))));
await t('non-owner cannot set crew role', assertFails(setDoc(P(bob,'members','m7'), m({role:'Lead'}))));
await t('owner can set crew role', assertSucceeds(setDoc(P(owner,'members','m8'), m({role:'Lead', pos:1, by:'owner'}))));
await t('non-owner cannot change existing role', assertFails(setDoc(P(bob,'members','m8'), m({role:'', by:'owner'}))));
await t('non-owner cannot hijack member by field', assertFails(setDoc(P(bob,'members','m8'), m({role:'Lead', pos:1, by:'bob'}))));
await t('non-owner cannot delete owner member', assertFails(deleteDoc(P(bob,'members','m8'))));
await t('creator can delete own member', assertSucceeds(deleteDoc(P(bob,'members','m1'))));
await t('owner can delete any member', assertSucceeds(deleteDoc(P(owner,'members','m2'))));
// expenses
await t('expense + by allowed', assertSucceeds(setDoc(P(bob,'expenses','e1'), e({by:'bob'}))));
await t('owner expense created', assertSucceeds(setDoc(P(owner,'expenses','e_own'), e({by:'owner'}))));
await t('non-owner cannot hijack expense by field', assertFails(setDoc(P(bob,'expenses','e_own'), e({by:'bob'}))));
await t('non-owner cannot delete owner expense', assertFails(deleteDoc(P(bob,'expenses','e_own'))));
await t('creator can delete own expense', assertSucceeds(deleteDoc(P(bob,'expenses','e1'))));
await t('owner can delete any expense', assertSucceeds(deleteDoc(P(owner,'expenses','e_own'))));
await t('expense without by allowed', assertSucceeds(setDoc(P(bob,'expenses','e2'), e())));
await t('expense + by 129 chars rejected', assertFails(setDoc(P(bob,'expenses','e3'), e({by:'x'.repeat(129)}))));
await t('expense + by number rejected', assertFails(setDoc(P(bob,'expenses','e4'), e({by:5}))));
await t('expense + unknown field rejected', assertFails(setDoc(P(bob,'expenses','e5'), e({evil:1}))));
await t('expense amount 0 rejected', assertFails(setDoc(P(bob,'expenses','e6'), e({amount:0}))));
await t('uneven split: weights aligned with split allowed', assertSucceeds(setDoc(P(bob,'expenses','w1'), e({by:'bob', weights:[1, 0.5]}))));
await t('uneven split: whole-number shares (int 2, 3) allowed', assertSucceeds(setDoc(P(bob,'expenses','w2'), e({by:'bob', weights:[2, 3]}))));
await t('uneven split: 1.5 share allowed', assertSucceeds(setDoc(P(bob,'expenses','w3'), e({by:'bob', weights:[1.5, 1]}))));
await t('fx: foreign currency fields allowed together', assertSucceeds(setDoc(P(bob,'expenses','fx1'), e({by:'bob', fxCur:'THB', fxAmt:120.5, fxRate:735.2}))));
await t('fx: currency without amount/rate rejected', assertFails(setDoc(P(bob,'expenses','fx2'), e({by:'bob', fxCur:'THB'}))));
await t('fx: amount without currency rejected', assertFails(setDoc(P(bob,'expenses','fx3'), e({by:'bob', fxAmt:5, fxRate:2}))));
await t('fx: zero or negative rate rejected', assertFails(setDoc(P(bob,'expenses','fx4'), e({by:'bob', fxCur:'THB', fxAmt:5, fxRate:0}))));
await t('fx: currency code too long rejected', assertFails(setDoc(P(bob,'expenses','fx5'), e({by:'bob', fxCur:'TOOLONGCODE', fxAmt:5, fxRate:2}))));
await t('settle flag (payment between riders) allowed', assertSucceeds(setDoc(P(bob,'expenses','st1'), e({by:'bob', settle:true}))));
await t('settle flag must be boolean', assertFails(setDoc(P(bob,'expenses','st2'), e({by:'bob', settle:'yes'}))));
await t('uneven split: length mismatch rejected', assertFails(setDoc(P(bob,'expenses','w4'), e({weights:[1]}))));
await t('uneven split: share outside allowed set rejected', assertFails(setDoc(P(bob,'expenses','w5'), e({weights:[1, 7]}))));
await t('uneven split: zero or negative share rejected', assertFails(setDoc(P(bob,'expenses','w6'), e({weights:[0, 1]}))));
await t('uneven split: non-list weights rejected', assertFails(setDoc(P(bob,'expenses','w7'), e({weights:'1,1'}))));
await t('uneven split: string shares rejected', assertFails(setDoc(P(bob,'expenses','w8'), e({weights:['1','1']}))));
const pl = (extra={}) => ({ day: 1, time: '19:00', kind: 'stay', title: 'Homestay', place: 'Dong Van', price: 450000, booked: false, who: 'm1', link: 'https://example.com/x', note: '', created: 1, ...extra });
await t('plan: owner can create a stay', assertSucceeds(setDoc(P(owner,'plans','p1'), pl())));
await t('plan: non-editor cannot create', assertFails(setDoc(P(bob,'plans','p2'), pl())));
await t('plan: non-editor can tick booked', assertSucceeds(setDoc(P(bob,'plans','p1'), pl({booked:true}))));
await t('plan: non-editor cannot change title', assertFails(setDoc(P(bob,'plans','p1'), pl({title:'Hacked'}))));
await t('plan: non-editor cannot change price while ticking booked', assertFails(setDoc(P(bob,'plans','p1'), pl({booked:true, price:1}))));
await t('plan: unknown kind rejected', assertFails(setDoc(P(owner,'plans','p3'), pl({kind:'casino'}))));
await t('plan: negative price rejected', assertFails(setDoc(P(owner,'plans','p4'), pl({price:-1}))));
await t('plan: unknown field rejected', assertFails(setDoc(P(owner,'plans','p5'), pl({evil:1}))));
await t('plan: day 61 rejected', assertFails(setDoc(P(owner,'plans','p6'), pl({day:61}))));
await t('plan: empty title rejected', assertFails(setDoc(P(owner,'plans','p7'), pl({title:''}))));
await t('plan: minimal doc (no optional fields) allowed', assertSucceeds(setDoc(P(owner,'plans','p8'), {day:2, title:'Pho', kind:'food', created:1})));
await t('plan: non-editor cannot delete', assertFails(deleteDoc(P(bob,'plans','p1'))));
await t('plan: owner can delete', assertSucceeds(deleteDoc(P(owner,'plans','p1'))));
await t('plan: anyone can read', assertSucceeds(getDoc(P(bob,'plans','p8'))));
const hist = (extra={}) => ({ ts: Date.now(), act: 'edit', title: 'Fuel', amt: 100000, name: 'Bob', note: 'Amount: 1 → 2', by: 'bob', ...extra });
await t('history: signed-in member can add an entry', assertSucceeds(setDoc(P(bob,'history','h1'), hist())));
await t('history: entry without name/note/by allowed', assertSucceeds(setDoc(P(bob,'history','h2'), { ts: 1, act: 'del', title: 'x' })));
await t('history: cannot impersonate another uid in by', assertFails(setDoc(P(bob,'history','h3'), hist({by:'owner'}))));
await t('history: unknown act rejected', assertFails(setDoc(P(bob,'history','h4'), hist({act:'purge'}))));
await t('history: unknown field rejected', assertFails(setDoc(P(bob,'history','h5'), hist({evil:1}))));
await t('history: 301-char note rejected', assertFails(setDoc(P(bob,'history','h6'), hist({note:'x'.repeat(301)}))));
await t('history: entries cannot be edited', assertFails(setDoc(P(bob,'history','h1'), hist({amt:5}))));
await t('history: entries cannot be deleted (even by the owner)', assertFails(deleteDoc(P(owner,'history','h1'))));
await t('history: anyone can read', assertSucceeds(getDoc(P(bob,'history','h1'))));
await t('fuel log: liters + odo + fuelFor allowed', assertSucceeds(setDoc(P(bob,'expenses','f1'), e({cat:'Xăng dầu', liters:3.5, odo:12345, fuelFor:'m1'}))));
await t('fuel log: whole-number liters allowed', assertSucceeds(setDoc(P(bob,'expenses','f2'), e({liters:4, odo:100}))));
await t('fuel log: zero liters rejected', assertFails(setDoc(P(bob,'expenses','f3'), e({liters:0}))));
await t('fuel log: 500 liters rejected', assertFails(setDoc(P(bob,'expenses','f4'), e({liters:500}))));
await t('fuel log: negative odometer rejected', assertFails(setDoc(P(bob,'expenses','f5'), e({odo:-5}))));
await t('fuel log: odometer over 1,000,000 rejected', assertFails(setDoc(P(bob,'expenses','f6'), e({odo:2000000}))));
await t('fuel log: string liters rejected', assertFails(setDoc(P(bob,'expenses','f7'), e({liters:'3'}))));
await t('fuel log: empty fuelFor rejected', assertFails(setDoc(P(bob,'expenses','f8'), e({fuelFor:''}))));
await t('undo delete: creator can re-create the expense with same id', (async () => { await assertSucceeds(deleteDoc(P(bob,'expenses','w1'))); await assertSucceeds(setDoc(P(bob,'expenses','w1'), e({by:'bob', weights:[1, 0.5]}))); })());
await t('expense empty split rejected', assertFails(setDoc(P(bob,'expenses','e7'), e({split:[]}))));
await t('expense + small photo allowed', assertSucceeds(setDoc(P(bob,'expenses','e8'), e({photo:'data:image/jpeg;base64,' + 'A'.repeat(5000)}))));
await t('expense + oversize photo rejected', assertFails(setDoc(P(bob,'expenses','e9'), e({photo:'A'.repeat(100001)}))));
await t('expense + photo number rejected', assertFails(setDoc(P(bob,'expenses','e10'), e({photo:5}))));
await t('member + bank allowed', assertSucceeds(setDoc(P(bob,'members','m9'), m({bank:'970436:0123456789'}))));
await t('member + malformed bank rejected', assertFails(setDoc(P(bob,'members','m10'), m({bank:'VCB 12345'}))));
await t('member + bank number rejected', assertFails(setDoc(P(bob,'members','m11'), m({bank:970436}))));
// route / permissions
const stop = (x={}) => ({ day:1, time:'08:00', title:'Gas', place:'', km:10, kind:'fuel', note:'', done:false, created:1, ...x });
await t('owner can add stop', assertSucceeds(setDoc(P(owner,'stops','s1'), stop())));
await t('non-owner cannot add stop', assertFails(setDoc(P(bob,'stops','s2'), stop())));
await t('non-owner can add adhoc stop', assertSucceeds(setDoc(P(bob,'stops','s3'), stop({adhoc:true,by:'Tom'}))));
await t('non-owner can toggle done', assertSucceeds(setDoc(P(bob,'stops','s1'), stop({done:true}))));
await t('non-owner cannot delete stop', assertFails(deleteDoc(P(bob,'stops','s1'))));
await t('owner can set day departure', assertSucceeds(setDoc(P(owner,'days','1'), {day:1,start:'07:00',by:'owner'})));
await t('non-owner cannot set day departure', assertFails(setDoc(P(bob,'days','2'), {day:2,start:'07:00'})));
// trip / enumeration / secrets
await t('read trip by code', assertSucceeds(getDoc(doc(bob,'trips',T))));
await t('list trips rejected', assertFails(getDocs(collection(bob,'trips'))));
await t('invalid trip id rejected', assertFails(getDoc(doc(bob,'trips','abc'))));
await t('recovery key unreadable', assertFails(getDoc(P(owner,'recovery','current'))));
await t('owner can store recovery key', assertSucceeds(setDoc(P(owner,'recovery','current'), {key:'ABCDEFGH23456789'})));
await t('bad-format recovery key rejected', assertFails(setDoc(P(owner,'recovery','current'), {key:'short'})));
await t('non-owner cannot write recovery key', assertFails(setDoc(P(bob,'recovery','current'), {key:'ABCDEFGH23456789'})));
await t('new device with WRONG key cannot take over', (async()=>{ const b=writeBatch(bob); b.set(P(bob,'takeovers','bob'),{key:'ZZZZZZZZ22222222'}); b.set(doc(bob,'trips',T),{ownerUid:'bob'},{merge:true}); await assertFails(b.commit()); })());
await t('new device with RIGHT key takes over', (async()=>{ const b=writeBatch(bob); b.set(P(bob,'takeovers','bob'),{key:'ABCDEFGH23456789'}); b.set(doc(bob,'trips',T),{ownerUid:'bob'},{merge:true}); await assertSucceeds(b.commit()); })());
await t('unauthenticated cannot claim ownership', assertFails(setDoc(doc(anon,'trips',T), {name:'X',created:1,ownerUid:'anon'}, {merge:true})));
await t('trip with extra field rejected', assertFails(setDoc(doc(bob,'trips','ZZZZ2345'), {name:'N',created:1,evil:1})));
await t('new trip created with owner (batch)', (async()=>{ const b=writeBatch(bob); b.set(doc(bob,'trips','NEWT2345'),{name:'N',created:1,ownerUid:'bob'}); b.set(doc(bob,'trips','NEWT2345','members','a'), m({by:'bob'})); b.set(doc(bob,'trips','NEWT2345','expenses','b'), e({by:'bob'})); await assertSucceeds(b.commit()); })());
await t('unknown top-level collection rejected', assertFails(setDoc(doc(bob,'secrets','x'),{a:1})));
// settlements & polls (v7.12)
await t('settlement mark paid allowed', assertSucceeds(setDoc(P(bob,'settlements','m1_m2'), {paid:true, amount:150000, at:1, by:'bob'})));
await t('settlement bad type rejected', assertFails(setDoc(P(bob,'settlements','m1_m3'), {paid:'yes', amount:100, at:1})));
await t('poll create allowed', assertSucceeds(setDoc(P(bob,'polls','p1'), {question:'Go where?', options:['Da Lat','Mang Den'], votes:{}, closed:false, by:'Bob', created:1})));
await t('poll single option rejected', assertFails(setDoc(P(bob,'polls','p2'), {question:'Bad?', options:['Only one'], votes:{}, closed:false, created:1})));
// bob took over ownership above, so 'owner' is now just a former owner without editing rights
await t('non-owner cannot delete poll', assertFails(deleteDoc(P(owner,'polls','p1'))));
await t('owner can delete poll', assertSucceeds(deleteDoc(P(bob,'polls','p1'))));

// member avatar (v7.13.6)
await t('member + small avatar allowed', assertSucceeds(setDoc(P(bob,'members','av1'), m({avatar:'data:image/jpeg;base64,' + 'A'.repeat(4000)}))));
await t('member + oversize avatar rejected', assertFails(setDoc(P(bob,'members','av2'), m({avatar:'A'.repeat(12001)}))));
await t('member + avatar number rejected', assertFails(setDoc(P(bob,'members','av3'), m({avatar:5}))));

console.log(`\n${pass} passed, ${fail} failed`);
await env.cleanup();
process.exit(fail ? 1 : 0);
