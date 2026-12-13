
export class Cooldowns {
  constructor(){this.items=new Map();}
  take(key,duration=2000,now=Date.now()) {const until=this.items.get(key)??0;if(until>now)throw new Error(`Wait ${Math.ceil((until-now)/1000)} seconds.`);this.items.set(key,now+duration);}
  sweep(now=Date.now()){for(const [key,until]of this.items)if(until<=now)this.items.delete(key);}
}
