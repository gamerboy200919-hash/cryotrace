(() => {
  const {api,byId,make,outbound,sites} = window.CryoAtlas;
  const select=byId("chat-site"), form=byId("chat-form"), input=byId("chat-question");
  const messages=byId("messages"), send=byId("chat-send"), mode=byId("chat-mode");
  let history = [];
  let chosen = "columbia";
  const requested = new URLSearchParams(location.search).get("site");
  const setSite = () => {
    chosen=select.value;
    byId("chat-heading").textContent=select.selectedOptions[0]?.textContent || "Glacier questions";
    byId("chat-atlas").href="globe.html?site="+encodeURIComponent(chosen);
    history=[];
    messages.replaceChildren();
    say("assistant","Ask me about "+byId("chat-heading").textContent+", or choose another glacier.");
  };
  function say(role, text, links = []) {
    const card=make("article","","message "+role);
    card.append(make("strong",role==="assistant"?"Cryo AI":"You"),make("p",text));
    for(const link of links.slice(0,8)) if(link.label&&link.url) card.append(outbound(link.label,link.url));
    messages.append(card);
    messages.scrollTop=messages.scrollHeight;
    return card;
  }
  sites().then(({sites:list})=>{
    for(const item of list) select.add(new Option(item.name,item.id));
    if(list.some(s=>s.id===requested)) select.value=requested;
    setSite();
  }).catch(()=>{mode.textContent="Glacier catalog unavailable";});
  api("health").then(x=>mode.textContent=x.visionModel?"Cryo AI":"Source records").catch(()=>{mode.textContent="API unavailable";});
  select.addEventListener("change",setSite);
  byId("prompts").addEventListener("click",e=>{
    if(e.target.tagName!=="BUTTON")return;
    input.value=e.target.textContent;
    input.focus();
  });
  form.addEventListener("submit",async e=>{
    e.preventDefault();
    const question=input.value.trim();
    if(!question||send.disabled)return;
    send.disabled=true;
    select.disabled=true;
    input.value="";
    say("user",question);
    const working=say("assistant","Checking glacier records…");
    try {
      const result=await api("chat",{site:chosen},{method:"POST",headers:{"Content-Type":"application/json"},
        signal:AbortSignal.timeout(80000),body:JSON.stringify({question,history})});
      working.remove();
      say("assistant",result.answer,result.sources || []);
      mode.textContent=result.mode;
      history=[...history,{role:"user",text:question},{role:"assistant",text:result.answer}].slice(-6);
    } catch(error){
      working.remove();
      say("assistant",error.message || "Cryo AI is temporarily unavailable.");
    } finally {send.disabled=false;select.disabled=false;input.focus();}
  });
})();