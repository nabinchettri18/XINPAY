import { useEffect,useState } from "react";
import { ArrowLeft,Gamepad2,ShieldCheck,RefreshCw } from "lucide-react";
import { supabase } from "./paymentConfig";
type PlanKey="starter"|"business"|"premium";
const names:Record<PlanKey,string>={starter:"Savings Account · Starter",business:"Corporate Account · Business",premium:"Current Account · Premium"};
const money=(minor:number)=>new Intl.NumberFormat("en-IN",{style:"currency",currency:"INR",maximumFractionDigits:2}).format(minor/100);
export default function GamingFundPage({planKey,onBack}:{planKey:PlanKey;onBack:()=>void}){
 const [amount,setAmount]=useState<number|null>(null);const [loading,setLoading]=useState(true);const [error,setError]=useState("");
 async function load(){setLoading(true);setError("");const {data,error}=await supabase.from("subscription_plans").select("gaming_fund_minor").eq("plan_key",planKey).maybeSingle();if(error)setError("Gaming Fund details are temporarily unavailable.");else if(data)setAmount(Number(data.gaming_fund_minor||0));else setError("This plan could not be found.");setLoading(false);}
 useEffect(()=>{void load()},[planKey]);
 return <div className="xp-gaming-page"><button className="xp-secondary xp-gaming-back" onClick={onBack}><ArrowLeft size={16}/> Back to dashboard</button><section className="xp-panel xp-gaming-panel"><div className="xp-gaming-icon"><Gamepad2 size={26}/></div><span className="xp-eyebrow">YOUR PLAN BENEFIT</span><h1>Gaming Fund</h1><p className="xp-gaming-plan">{names[planKey]}</p><div className="xp-gaming-amount-label">Gaming Fund allocation</div><strong className="xp-gaming-amount">{loading?"Loading…":amount===null?"—":money(amount)}</strong>{error&&<div className="xp-proof-error">{error}</div>}<div className="xp-gaming-info"><ShieldCheck size={17}/><span>This amount is configured by EASEPAY administrators for the selected plan. Each plan has a separate Gaming Fund allocation.</span></div><button className="xp-secondary" onClick={load} disabled={loading}><RefreshCw size={15}/> Refresh amount</button></section></div>;
}
