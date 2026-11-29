import{c as q,V as ve,u as te,a as Ne,b as le,e as fe,d as oe,h as O,r as h,W as X,i as we,l as e,K as re,U as ee,m as n,L as Se,A as Ce,B as l,T as ce,P as ae,s as U,O as M,Y as F,E as se,Q as _e,w as T,Z as ie,F as ne,o as E,_ as ze,$ as I,M as Ae,x as K,a0 as Be,a1 as Pe,n as De,a2 as Me}from"./index-BsdW4DFE.js";import{P as Te,I as Ke,a as qe}from"./BillDetail-nWs-PrHj.js";import{CustomerForm as Le}from"./Customers-txRXc3_a.js";import{P as He}from"./PlanLock-BHdGqmlD.js";import{P as We}from"./phone-Btwoz_TJ.js";import{M as Re}from"./message-square-DmRMQrII.js";import"./printer-CM-tq0pl.js";import"./undo-2-tMltREUr.js";import"./ban-CenxGKDY.js";import"./file-braces-DjnEytlL.js";import"./ExportMenu-D2A6P6uH.js";import"./chevron-down-DVMiXPEw.js";import"./rotate-ccw-CMUje9eb.js";/**
 * @license lucide-react v1.77.0 - ISC
 *
 * This source code is licensed under the ISC license.
 * See the LICENSE file in the root directory of this source tree.
 */const de={name:"copy",size:24,node:[["rect",{width:"14",height:"14",x:"8",y:"8",rx:"2",ry:"2",key:"17jyea"}],["path",{d:"M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2",key:"zix9uf"}]]};de.node;const Fe=q(de);/**
 * @license lucide-react v1.77.0 - ISC
 *
 * This source code is licensed under the ISC license.
 * See the LICENSE file in the root directory of this source tree.
 */const he={name:"link-2",size:24,node:[["path",{d:"M9 17H7A5 5 0 0 1 7 7h2",key:"8i5ue5"}],["path",{d:"M15 7h2a5 5 0 1 1 0 10h-2",key:"1b9ql8"}],["line",{x1:"8",x2:"16",y1:"12",y2:"12",key:"1jonct"}]]};he.node;const Oe=q(he);/**
 * @license lucide-react v1.77.0 - ISC
 *
 * This source code is licensed under the ISC license.
 * See the LICENSE file in the root directory of this source tree.
 */const me={name:"refresh-cw",size:24,node:[["path",{d:"M3 12a9 9 0 0 1 9-9 9.75 9.75 0 0 1 6.74 2.74L21 8",key:"v9h5vc"}],["path",{d:"M21 3v5h-5",key:"1q7to0"}],["path",{d:"M21 12a9 9 0 0 1-9 9 9.75 9.75 0 0 1-6.74-2.74L3 16",key:"3uifl3"}],["path",{d:"M8 16H3v5",key:"1cv678"}]]};me.node;const Ue=q(me);/**
 * @license lucide-react v1.77.0 - ISC
 *
 * This source code is licensed under the ISC license.
 * See the LICENSE file in the root directory of this source tree.
 */const ue={name:"unlink",size:24,node:[["path",{d:"m18.84 12.25 1.72-1.71h-.02a5.004 5.004 0 0 0-.12-7.07 5.006 5.006 0 0 0-6.95 0l-1.72 1.71",key:"yqzxt4"}],["path",{d:"m5.17 11.75-1.71 1.71a5.004 5.004 0 0 0 .12 7.07 5.006 5.006 0 0 0 6.95 0l1.71-1.71",key:"4qinb0"}],["line",{x1:"8",x2:"8",y1:"2",y2:"5",key:"1041cp"}],["line",{x1:"2",x2:"5",y1:"8",y2:"8",key:"14m1p5"}],["line",{x1:"16",x2:"16",y1:"19",y2:"22",key:"rzdirn"}],["line",{x1:"19",x2:"22",y1:"16",y2:"16",key:"ox905f"}]]};ue.node;const Ee=q(ue);function ra(){const{id:o}=ve(),{t:s,err:p}=te(),{me:S}=Ne(),m=le(),y=fe(),C=oe(),g=O({queryKey:["customer",o],queryFn:()=>K(`/api/customers/${o}`)}),[v,N]=h.useState(!1),[f,w]=h.useState(!1),[L,k]=h.useState(!1),[_,t]=h.useState(!1),[c,pe]=h.useState(null),[xe,H]=h.useState(!1),[ye,z]=h.useState(!1),[j,Y]=h.useState(""),[Q,V]=h.useState(X()),[ke,G]=h.useState(!1),[je,W]=h.useState(""),[d,R]=h.useState(null),b=g.data;if(we(b?.customer.name||s("Customer","ग्राहक","Customer")),g.isLoading)return e.jsx("div",{className:"page",children:e.jsx(re,{rows:10})});if(!b)return e.jsx("div",{className:"page",children:e.jsx("p",{children:p(g.error)})});const a=b.customer,A={today:s("Today","आज","Aaj"),yesterday:s("Yesterday","कल","Kal")},$=b.invoices.filter(i=>i.pending_amount>0&&!i.cancelled).sort((i,r)=>i.date.localeCompare(r.date)).map(i=>i.due_date).filter(Boolean).sort()[0],B=$?-ee($):0,P=()=>["customer","customers","invoices","dash-summary","alerts","day-end"].forEach(i=>C.invalidateQueries({queryKey:i==="customer"?["customer",o]:[i]})),be=async()=>{try{const i=await K(`/api/customers/${o}/reminder-link`);Be(i.url)}catch(i){m({text:p(i),tone:"error"})}},$e=i=>(Me||window.location.origin)+i,J=async(i=!1)=>{try{const r=await T(`/api/customers/${o}/hisab-link${i?"/regenerate":""}`);pe($e(r.url_path)),H(!0),P()}catch(r){m({text:p(r),tone:"error"})}},x=S?.business?.name||"BizYour",u=a.pending,Z=c?s(u>0?`👋 Hello ${a.name}!

🏪 *${x}* — your account:

💰 Balance: ${n(u)}
📋 Total bill: ${n(a.total_billed)}
✅ You paid: ${n(a.total_received)}

🔗 Full account here:
${c}

Thank you! 🙏`:u<0?`👋 Hello ${a.name}!

🏪 *${x}* — your account:

💰 You paid extra — we owe you ${n(-u)}
📋 Total bill: ${n(a.total_billed)}
✅ You paid: ${n(a.total_received)}

🔗 Full account here:
${c}

Thank you! 🙏`:`👋 Hello ${a.name}!

🏪 Your account at *${x}* is clear — nothing to pay. ✅

🔗 Full account here:
${c}

Thank you! 🙏`,u>0?`👋 नमस्ते ${a.name} जी!

🏪 *${x}* — आपका हिसाब:

💰 बाकी: ${n(u)}
📋 कुल बिल: ${n(a.total_billed)}
✅ आपने दिया: ${n(a.total_received)}

🔗 पूरा हिसाब यहां:
${c}

धन्यवाद! 🙏`:u<0?`👋 नमस्ते ${a.name} जी!

🏪 *${x}* — आपका हिसाब:

💰 आपने ज़्यादा दे दिया — हमें आपको ${n(-u)} देने हैं
📋 कुल बिल: ${n(a.total_billed)}
✅ आपने दिया: ${n(a.total_received)}

🔗 पूरा हिसाब यहां:
${c}

धन्यवाद! 🙏`:`👋 नमस्ते ${a.name} जी!

🏪 *${x}* पर आपका हिसाब साफ़ है — कुछ देना नहीं है। ✅

🔗 पूरा हिसाब यहां:
${c}

धन्यवाद! 🙏`,u>0?`👋 Namaste ${a.name} ji!

🏪 *${x}* — aapka hisaab:

💰 Baaki: ${n(u)}
📋 Kul bill: ${n(a.total_billed)}
✅ Aapne diya: ${n(a.total_received)}

🔗 Poora hisaab yahan:
${c}

Dhanyavaad! 🙏`:u<0?`👋 Namaste ${a.name} ji!

🏪 *${x}* — aapka hisaab:

💰 Aapne zyada de diya — humein aapko ${n(-u)} dene hain
📋 Kul bill: ${n(a.total_billed)}
✅ Aapne diya: ${n(a.total_received)}

🔗 Poora hisaab yahan:
${c}

Dhanyavaad! 🙏`:`👋 Namaste ${a.name} ji!

🏪 *${x}* par aapka hisaab clear hai — kuch dena nahi hai. ✅

🔗 Poora hisaab yahan:
${c}

Dhanyavaad! 🙏`):"";return e.jsxs("div",{className:"page",children:[e.jsxs(Se,{to:"/customers",className:"back-link",children:[e.jsx(Ce,{size:14})," ",s("Customers","ग्राहक","Customers")]}),e.jsxs("header",{className:"page-head",children:[e.jsxs("div",{className:"grow",children:[e.jsx("h1",{children:a.name}),e.jsxs("p",{className:"page-sub row",style:{gap:12,flexWrap:"wrap"},children:[a.phone?e.jsxs("a",{href:`tel:${a.phone}`,className:"row",style:{gap:4},children:[e.jsx(We,{size:13})," ",a.phone]}):e.jsx("span",{children:s("No mobile number","मोबाइल नहीं","Mobile nahi")}),a.city&&e.jsx("span",{children:a.city}),a.gstin&&e.jsxs("span",{children:["GSTIN ",a.gstin]})]})]}),e.jsxs("div",{className:"page-actions",children:[e.jsx(l,{icon:e.jsx(Te,{size:16}),onClick:()=>w(!0),children:s("Edit","बदलें","Badlo")}),e.jsx(l,{variant:"danger",icon:e.jsx(ce,{size:16}),onClick:()=>k(!0),children:s("Delete","हटाएं","Hatao")}),e.jsx(l,{variant:"primary",icon:e.jsx(ae,{size:16}),onClick:()=>y("/pos"),children:s("New bill","नया बिल","Naya bill")})]})]}),e.jsxs("section",{className:"khata",children:[e.jsxs("div",{className:"khata-figure",children:[e.jsx("span",{className:"strip-label",children:a.pending>0?s("Owes you","आपको देना है","Aapko dena hai"):s("Account settled","हिसाब साफ़","Hisaab saaf")}),e.jsx(U,{value:a.pending,tone:a.pending>0?"owed":void 0,className:"khata-amount"}),e.jsx("span",{className:"strip-note",children:a.pending>0&&$?B>0?s(`Oldest due ${B} days ago`,`सबसे पुराना ${B} दिन पहले देय था`,`Sabse purana ${B} din pehle due tha`):s(`Next due ${M($,A)}`,`अगली तारीख ${M($,A)}`,`Agli tareekh ${M($,A)}`):`${s("Billed","कुल बिल","Kul bill")} ${n(a.total_billed)} · ${s("received","मिला","mila")} ${n(a.total_received)}`}),a.credit_limit!=null&&e.jsxs("span",{className:"strip-note",children:[s("Credit limit","क्रेडिट लिमिट","Credit limit")," ",n(a.credit_limit)," · ",a.pending>a.credit_limit?s("over limit","लिमिट से ऊपर","limit se upar"):s(`${n(Math.max(0,a.credit_limit-a.pending))} headroom`,`${n(Math.max(0,a.credit_limit-a.pending))} बाकी`,`${n(Math.max(0,a.credit_limit-a.pending))} baaki`)]})]}),e.jsxs("div",{className:"khata-actions",children:[e.jsx(l,{variant:"primary",size:"lg",icon:e.jsx(Ke,{size:18}),disabled:a.pending<=0,onClick:()=>N(!0),children:s("Record payment","भुगतान दर्ज करें","Payment likho")}),e.jsx(l,{size:"lg",icon:e.jsx(ae,{size:18}),onClick:()=>{Y(""),V(X()),W(""),z(!0)},children:s("Udhaar diya","उधार दिया","Udhaar diya")}),e.jsx(l,{size:"lg",icon:e.jsx(F,{size:18}),disabled:a.pending<=0||!a.phone,onClick:be,title:a.phone?void 0:s("Add a mobile number first","पहले मोबाइल नंबर जोड़ें","Pehle mobile number jodo"),children:s("Remind on WhatsApp","WhatsApp पर याद दिलाएं","WhatsApp pe yaad dilao")}),e.jsx(l,{size:"lg",icon:e.jsx(Oe,{size:18}),onClick:()=>J(!1),children:s("Share hisab link","हिसाब link भेजें","Hisaab link bhejo")})]})]}),d&&e.jsxs("div",{className:"banner banner-info",style:{marginBottom:16},children:[e.jsx("span",{className:"grow",children:d.kind==="payment"?s(`${n(d.amount)} received from ${a.name}. New balance ${n(a.pending)}.`,`${n(d.amount)} ${a.name} से मिला। नया बाकी ${n(a.pending)}।`,`${n(d.amount)} ${a.name} se mila. Naya baaki ${n(a.pending)}.`):s(`${n(d.amount)} udhaar added to ${a.name}’s khata. New balance ${n(a.pending)}.`,`${a.name} के खाते में ${n(d.amount)} उधार जुड़ा। नया बाकी ${n(a.pending)}।`,`${a.name} ke khate me ${n(d.amount)} udhaar juda. Naya baaki ${n(a.pending)}.`)}),e.jsx(l,{size:"sm",icon:e.jsx(F,{size:14}),disabled:!a.phone,onClick:()=>{const i=S?.business?.name||"BizYour",r=d.kind==="payment"?s(`Namaste ${a.name} ji, this is ${i} — your payment of ${n(d.amount)} is received. Thank you! Balance now: ${n(a.pending)}.`,`नमस्ते ${a.name} जी, ${i} की ओर से — आपका ${n(d.amount)} भुगतान मिल गया। धन्यवाद! अब बाकी: ${n(a.pending)}।`,`Namaste ${a.name} ji, ${i} se — aapka ${n(d.amount)} payment mil gaya. Dhanyavaad! Ab baaki: ${n(a.pending)}.`):s(`Namaste ${a.name} ji, this is ${i} — ${n(d.amount)} udhaar is added to your khata. Total pending now: ${n(a.pending)}.`,`नमस्ते ${a.name} जी, ${i} की ओर से — आपके खाते में ${n(d.amount)} उधार जुड़ा। कुल बाकी अब: ${n(a.pending)}।`,`Namaste ${a.name} ji, ${i} se — aapke khate me ${n(d.amount)} udhaar juda. Kul baaki ab: ${n(a.pending)}.`);se(a.phone,r)||m({text:s("No mobile number for this customer","इस ग्राहक का mobile number नहीं है","Is customer ka mobile number nahi hai"),tone:"error"})},children:s("Tell them on WhatsApp","WhatsApp पर बताएं","WhatsApp pe batao")}),e.jsx(l,{size:"sm",variant:"ghost",onClick:()=>R(null),children:s("Dismiss","हटाएं","Hatao")})]}),e.jsxs("section",{className:"panel",children:[e.jsxs("header",{className:"panel-head",children:[e.jsx("h2",{children:s("Bills","बिल","Bills")}),e.jsx("span",{className:"muted num",style:{fontSize:13},children:b.invoices.length})]}),b.invoices.length?e.jsx("div",{className:"table-wrap",children:e.jsxs("table",{className:"table",children:[e.jsx("thead",{children:e.jsxs("tr",{children:[e.jsx("th",{children:s("Bill","बिल","Bill")}),e.jsx("th",{children:s("Date","तारीख","Date")}),e.jsx("th",{className:"r",children:s("Total","कुल","Kul")}),e.jsx("th",{className:"r hide-mobile",children:s("Paid","मिला","Mila")}),e.jsx("th",{className:"r",children:s("Unpaid","बाकी","Baaki")}),e.jsx("th",{className:"hide-mobile",children:s("Status","स्थिति","Status")})]})}),e.jsx("tbody",{children:b.invoices.map(i=>e.jsxs("tr",{className:"clickable",tabIndex:0,onClick:()=>y(`/bills/${i.id}`),onKeyDown:r=>r.key==="Enter"&&y(`/bills/${i.id}`),children:[e.jsx("td",{className:"num primary",children:i.kind==="opening"?s("Opening","पुराना","Purana"):`#${i.bill_no}`}),e.jsx("td",{children:M(i.date,A)}),e.jsx("td",{className:"r num",children:n(i.total)}),e.jsx("td",{className:"r num hide-mobile",children:n(i.paid_amount)}),e.jsx("td",{className:"r",children:i.pending_amount>0&&!i.cancelled?e.jsx(U,{value:i.pending_amount,tone:"owed"}):e.jsx("span",{className:"muted",children:"—"})}),e.jsx("td",{className:"hide-mobile",children:e.jsx(_e,{status:i.status,cancelled:i.cancelled,overdue:!!i.due_date&&i.pending_amount>0&&ee(i.due_date)<0})})]},i.id))})]})}):e.jsx("p",{className:"muted",style:{padding:16},children:s("No bills for this customer yet.","इस ग्राहक का कोई बिल नहीं।","Is customer ka koi bill nahi.")})]}),e.jsx(Ie,{customerId:o}),e.jsx(qe,{open:v,onClose:()=>N(!1),max:a.pending,title:`${s("Payment from","भुगतान —","Payment —")} ${a.name}`,note:s("applied to the oldest bills first","सबसे पुराने बिल में पहले जुड़ेगा","sabse purane bill me pehle judega"),onSave:async(i,r,ge)=>{const D=(await T(`/api/customers/${o}/vasuli`,{amount:i,mode:r,date:ge})).allocations?.length||0;m({text:s(`${n(i)} received — applied to ${D} bill${D===1?"":"s"}`,`${n(i)} मिला — ${D} बिल में जुड़ा`,`${n(i)} mila — ${D} bill me juda`)}),R({kind:"payment",amount:i}),P()}}),e.jsx(ie,{open:ye,onClose:()=>z(!1),title:s("Udhaar diya — no bill","उधार दिया — बिना बिल","Udhaar diya — bina bill"),footer:e.jsxs(e.Fragment,{children:[e.jsx(l,{onClick:()=>z(!1),children:s("Close","बंद","Band")}),e.jsx(l,{variant:"primary",loading:ke,disabled:!(Number(j)>0),onClick:async()=>{G(!0),W("");try{await T(`/api/customers/${o}/khata`,{amount:Number(j),date:Q}),m({text:s(`${n(Number(j))} udhaar added to ${a.name}’s khata`,`${a.name} के खाते में ${n(Number(j))} उधार जुड़ा`,`${a.name} ke khate me ${n(Number(j))} udhaar juda`)}),R({kind:"khata",amount:Number(j)}),z(!1),P()}catch(i){W(p(i))}finally{G(!1)}},children:s("Add to khata","खाते में जोड़ें","Khate me jodo")})]}),children:e.jsxs("div",{className:"stack",style:{gap:16},children:[e.jsx("p",{className:"muted",style:{margin:0},children:s("Record credit given without a bill — it shows in the khata like an opening balance and can be collected with Vasuli. No items, no stock, no GST.","बिना बिल के उधार लिखें — खाते में पुराने बाकी की तरह दिखेगा और Vasuli से वसूला जा सकता है। कोई सामान नहीं, stock नहीं, GST नहीं।","Bina bill ke udhaar likho — khate me purane baaki ki tarah dikhega aur Vasuli se vasoola ja sakta hai. Koi saaman nahi, stock nahi, GST nahi.")}),e.jsx(ne,{label:s("Amount ₹","रकम ₹","Rakam ₹"),error:je,children:i=>e.jsx(E,{id:i,numeric:!0,inputMode:"decimal",value:j,onChange:r=>Y(r.target.value.replace(/[^\d.]/g,"")),autoFocus:!0})}),e.jsx(ne,{label:s("Date","तारीख","Date"),children:i=>e.jsx(E,{id:i,type:"date",value:Q,onChange:r=>V(r.target.value)})})]})}),e.jsx(Le,{open:f,onClose:()=>w(!1),initial:a}),e.jsx(ie,{open:xe,onClose:()=>H(!1),title:s("Hisab link","हिसाब link","Hisaab link"),children:e.jsxs("div",{className:"stack",style:{gap:16},children:[e.jsx("p",{className:"muted",children:s(`Anyone with this link can see ${a.name}’s bills, payments and balance — nothing else. Turn it off any time.`,`इस link से कोई भी ${a.name} के बिल, भुगतान और बाकी देख सकता है — और कुछ नहीं। कभी भी बंद करें।`,`Is link se koi bhi ${a.name} ke bill, payment aur baaki dekh sakta hai — aur kuch nahi. Kabhi bhi band karo.`)}),e.jsxs("div",{className:"copy-box",children:[e.jsx("span",{className:"ellipsis grow num",style:{fontSize:13},children:c}),e.jsx(l,{size:"sm",icon:e.jsx(Fe,{size:14}),onClick:()=>{navigator.clipboard?.writeText(c||""),m({text:s("Link copied","Link copy हुआ","Link copy hua")})},children:s("Copy","कॉपी","Copy")})]}),a.phone&&c&&e.jsxs("div",{className:"row",style:{gap:8,flexWrap:"wrap"},children:[e.jsx(l,{variant:"primary",icon:e.jsx(F,{size:16}),onClick:()=>{se(a.phone,Z)||m({text:s("No mobile number for this customer","इस ग्राहक का mobile number नहीं है","Is customer ka mobile number nahi hai"),tone:"error"})},children:s("Send on WhatsApp","WhatsApp पर भेजें","WhatsApp pe bhejo")}),e.jsxs("a",{className:"btn",href:ze(a.phone,Z),children:[e.jsx(Re,{size:16})," ",s("Send by SMS","SMS से भेजें","SMS se bhejo")]})]}),e.jsxs("div",{className:"row",style:{gap:8},children:[e.jsx(l,{size:"sm",icon:e.jsx(Ue,{size:14}),onClick:()=>J(!0),children:s("New link (old one stops)","नया link (पुराना बंद)","Naya link (purana band)")}),e.jsx(l,{size:"sm",variant:"danger",icon:e.jsx(Ee,{size:14}),onClick:async()=>{try{await I(`/api/customers/${o}/hisab-link`),H(!1),P(),m({text:s("Link turned off","Link बंद हुआ","Link band hua")})}catch(i){m({text:p(i),tone:"error"})}},children:s("Turn off","बंद करें","Band karo")})]})]})}),e.jsx(Ae,{open:L,onClose:()=>k(!1),label:s("Delete customer","ग्राहक हटाएं","Customer hatao"),children:e.jsxs("div",{className:"stack",style:{gap:12},children:[e.jsx("p",{children:s(`Delete ${a.name}? This cannot be undone.`,`${a.name} को हटाएं? यह वापस नहीं होगा।`,`${a.name} ko hatao? Ye wapas nahi hoga.`)}),e.jsx("p",{className:"muted",children:s("A customer with any bill — even a cancelled one — cannot be deleted, so past bills and reports stay correct. To remove such a customer, cancel their bills first.","जिस ग्राहक का कोई भी बिल बना है — रद्द वाला भी — वह हटाया नहीं जा सकता, ताकि पुराने बिल और रिपोर्ट सही रहें। ऐसे ग्राहक को हटाना है तो पहले उसके बिल रद्द करें।","Jis customer ka koi bhi bill bana hai — cancel wala bhi — wo hataya nahi ja sakta, taaki purane bill aur report sahi rahen. Aise customer ko hatana hai to pehle uske bill cancel karo.")}),e.jsxs("div",{className:"row",style:{gap:8,justifyContent:"flex-end"},children:[e.jsx(l,{onClick:()=>k(!1),children:s("Keep","रखें","Rakho")}),e.jsx(l,{variant:"danger",loading:_,onClick:async()=>{t(!0);try{await I(`/api/customers/${o}`),k(!1),m({text:s(`${a.name} deleted`,`${a.name} हट गया`,`${a.name} hat gaya`)}),y("/customers")}catch(i){const r=String(i?.message||"");m({text:r.includes("customer_has_invoices")?s(`${a.name} has bills, so this customer cannot be deleted. Cancel their bills first.`,`${a.name} के बिल हैं, इसलिए यह ग्राहक हटाया नहीं जा सकता। पहले उसके बिल रद्द करें।`,`${a.name} ke bill hain, isliye ye customer hataya nahi ja sakta. Pehle uske bill cancel karo.`):p(i),tone:"error"})}finally{t(!1)}},children:s("Delete customer","ग्राहक हटाएं","Customer hatao")})]})]})})]})}function Ie({customerId:o}){const{t:s,err:p}=te(),S=Pe(),m=oe(),y=le(),C=O({queryKey:["special-rates",o],queryFn:()=>K(`/api/customers/${o}/prices`)}),g=O({queryKey:["products"],queryFn:()=>K("/api/products")}),[v,N]=h.useState(""),[f,w]=h.useState(""),[L,k]=h.useState(!1);if(S==="free")return e.jsxs("section",{className:"panel",children:[e.jsx("header",{className:"panel-head",children:e.jsx("h2",{children:s("Special rates","खास भाव","Special rates")})}),e.jsx("div",{style:{padding:16},children:e.jsx(He,{need:"billing",feature:s("Special rates","खास भाव","Special rates")})})]});const _=C.data?.prices||[];return e.jsxs("section",{className:"panel",children:[e.jsxs("header",{className:"panel-head",children:[e.jsx("h2",{children:s("Special rates","खास भाव","Special rates")}),e.jsx("span",{className:"muted",style:{fontSize:13},children:s("One price per item, just for this customer — beats the tier price on bills.","हर सामान का एक भाव, सिर्फ़ इस ग्राहक के लिए — बिल पर tier भाव से ऊपर।","Har saaman ka ek bhaav, sirf is customer ke liye — bill par tier bhaav se upar.")})]}),C.isLoading?e.jsx("div",{style:{padding:16},children:e.jsx(re,{rows:3})}):_.length===0?e.jsx("p",{className:"muted",style:{padding:"0 16px"},children:s("No special rates yet.","अभी कोई खास भाव नहीं।","Abhi koi khaas bhaav nahi.")}):e.jsx("div",{className:"list",children:_.map(t=>e.jsxs("div",{className:"list-row",children:[e.jsx("div",{className:"grow",style:{minWidth:0},children:e.jsx("div",{className:"title ellipsis",children:t.product_name})}),e.jsx(U,{value:t.price}),e.jsx("button",{className:"icon-btn icon-btn-sm","aria-label":s("Remove","हटाएं","Hatao"),onClick:async()=>{try{await I(`/api/customers/${o}/prices/${t.product_id}`),m.invalidateQueries({queryKey:["special-rates",o]})}catch(c){y({text:p(c),tone:"error"})}},children:e.jsx(ce,{size:15})})]},t.product_id))}),e.jsxs("div",{className:"panel-body row",style:{gap:8,flexWrap:"wrap"},children:[e.jsxs(De,{value:v,onChange:t=>N(t.target.value),style:{flex:"2 1 160px"},children:[e.jsx("option",{value:"",children:s("Pick a product…","सामान चुनें…","Saaman chuno…")}),(g.data?.products||[]).map(t=>e.jsxs("option",{value:t.id,children:[t.name," · ",n(t.sell_price)]},t.id))]}),e.jsx(E,{numeric:!0,inputMode:"decimal",placeholder:s("Rate ₹","भाव ₹","Rate ₹"),value:f,onChange:t=>w(t.target.value.replace(/[^\d.]/g,"")),style:{flex:"1 1 90px"}}),e.jsx(l,{variant:"primary",loading:L,disabled:!v||!(Number(f)>0),onClick:async()=>{k(!0);try{await T(`/api/customers/${o}/prices`,{product_id:Number(v),price:Number(f)}),w(""),N(""),m.invalidateQueries({queryKey:["special-rates",o]}),y({text:s("Rate saved","भाव सेव हुआ","Bhaav save hua")})}catch(t){y({text:p(t),tone:"error"})}finally{k(!1)}},children:s("Save rate","भाव सेव करें","Bhaav save karo")})]})]})}export{ra as default};
