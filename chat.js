(() => {
  const {api,byId,make,appendAnswer,sites,view} = window.CryoAtlas;
  const select=byId("chat-site"), form=byId("chat-form"), input=byId("chat-question");
  const messages=byId("messages"), send=byId("chat-send"), mode=byId("chat-mode");
  const popular=byId("popular-questions"), followups=byId("followup-questions");
  const popularStatus=byId("popular-status"), followupStatus=byId("followup-status");
  let history = [];
  let chosen = "columbia";
  let all=[];
  const requested = new URLSearchParams(location.search).get("site");
  const buttonFor=(question,count)=>{
    const button=make("button",question);
    button.type="button";
    button.dataset.question=question;
    if(count>0)button.append(make("small",count+" "+(count===1?"question":"questions")));
    return button;
  };
  function showPopular(data){
    const ranked=data.questions || [];
    popularStatus.textContent=ranked.length ? "Based on answered questions about this glacier."
      : "No ranked topics yet. Try one of these question starters.";
    const starters=ranked.length ? [] : data.starters || [];
    popular.replaceChildren(...ranked.map(item=>buttonFor(item.question,item.count)),...starters.map(q=>buttonFor(q)));
  }
  function showFollowups(questions, status){
    followupStatus.textContent=status;
    followups.replaceChildren(...questions.map(q=>buttonFor(q)));
  }
  const setSite = () => {
    chosen=select.value;
    byId("chat-heading").textContent=select.selectedOptions[0]?.textContent || "Glacier questions";
    byId("chat-atlas").href="globe.html?site="+encodeURIComponent(chosen);
    history=[];
    messages.replaceChildren();
    showFollowups([],"Ask a question to see ideas for what to ask next.");
    const selected=chosen;
    popular.replaceChildren();
    popularStatus.textContent="Loading glacier question topics…";
    api("popular",{site:selected}).then(data=>{
      if(chosen===selected)showPopular(data);
    }).catch(()=>{if(chosen===selected)popularStatus.textContent="Question topics are temporarily unavailable.";});
    say("assistant","Ask me about "+byId("chat-heading").textContent+", or choose another glacier.");
  };
  function say(role, text, links = [], notice = false, researchStatus) {
    const card=make("article","","message "+role);
    card.append(make("strong",notice?"Cryo AI status":role==="assistant"?"Cryo AI":"You"));
    if(role==="assistant")appendAnswer(card,text,links,notice,researchStatus);
    else card.append(make("p",text));
    messages.append(card);
    messages.scrollTop=messages.scrollHeight;
    return card;
  }
  sites().then(({sites:list})=>{
    all=list;
    for(const item of list) select.add(new Option(item.name,item.id));
    if(list.some(s=>s.id===requested)) select.value=requested;
    setSite();
    send.disabled=false;
  }).catch(()=>{mode.textContent="Glacier catalog unavailable";});
  api("health").then(x=>mode.textContent=x.visionModel?"Ask a question":"Generation unavailable").catch(()=>{mode.textContent="API unavailable";});
  select.addEventListener("change",setSite);
  for(const panel of [popular,followups])panel.addEventListener("click",e=>{
    const button=e.target.closest("button[data-question]");
    if(!button||send.disabled)return;
    input.value=button.dataset.question;
    form.requestSubmit();
  });
  form.addEventListener("submit",async e=>{
    e.preventDefault();
    const question=input.value.trim();
    if(!question||send.disabled||!all.length)return;
    const mentioned=all.find(site=>{
      const short=site.name.replace(/\s+(Glacier|Isbræ).*$/i,"").toLowerCase();
      return short.length>3 && question.toLowerCase().includes(short);
    });
    if(mentioned&&mentioned.id!==chosen){select.value=mentioned.id;setSite();}
    send.disabled=true;
    select.disabled=true;
    input.value="";
    say("user",question);
    showFollowups([],"Preparing follow-up questions…");
    const research=byId("web-research").checked;
    const working=say("assistant",research?"Checking glacier records and published research…":"Checking glacier records…");
    try {
      const result=await api("chat",{site:chosen},{method:"POST",headers:{"Content-Type":"application/json"},
        signal:AbortSignal.timeout(90000),body:JSON.stringify({question,history,view:view(chosen),research})});
      working.remove();
      if(result.popular)showPopular(result.popular);
      showFollowups(result.followups || [],result.generated?"Select a question to ask Cryo AI.":"Follow-ups will appear after an answer.");
      const answerCard=say("assistant",result.answer,result.sources || [],!result.generated,result.researchStatus);
      if(result.action?.type==="focus" && result.action.site===chosen) {
        const move=make("a","Open the focused map ↗","outline");
        const params=new URLSearchParams({site:chosen,focus:"1",layer:result.action.layer});
        if(Array.isArray(result.action.point)){params.set("lon",result.action.point[0]);params.set("lat",result.action.point[1]);}
        move.href="globe.html?"+params+"#map-answer";
        answerCard.append(move);
        if(result.generated)try{
          sessionStorage.setItem("cryo-map-answer",JSON.stringify({site:chosen,answer:result.answer,sources:result.sources || [],researchStatus:result.researchStatus}));
        }catch{}
        if(result.generated)location.assign(move.href);
      }
      mode.textContent=result.mode;
      if(result.generated)history=[...history,{role:"user",text:question},{role:"assistant",text:result.answer}].slice(-6);
    } catch(error){
      working.remove();
      mode.textContent="Request failed";
      showFollowups([],"Follow-ups will appear after an answer.");
      say("assistant",error.message || "Cryo AI is temporarily unavailable.",[],true);
    } finally {send.disabled=false;select.disabled=false;input.focus();}
  });
})();