type FilterCase = { quality_category?: string; contains_add?: boolean|null; municipalities?: Array<{number:string}>; stop_areas?: Array<{gid:string}> };
export const isComparable=(c:FilterCase)=>[
    "HIGH_GEOMETRY_AGREEMENT",
    "PARTIAL_GEOMETRY_AGREEMENT",
    "LOW_GEOMETRY_AGREEMENT"
  ].includes(c.quality_category??"");
export const qualityMatches=(c:FilterCase, qualityFilter:string)=>qualityFilter==='ALL'||c.quality_category===qualityFilter;
export const addMatches=(c:FilterCase, addFilter:'all'|'yes'|'no'|'unknown')=>addFilter==='all'||(addFilter==='yes'?c.contains_add===true:addFilter==='no'?c.contains_add===false:c.contains_add==null);
export const stopAreaMatches=(c:FilterCase, stopAreaSelected:string)=>!stopAreaSelected||Boolean(c.stop_areas?.some(a=>a.gid===stopAreaSelected));
export const municipalityMatches=(c:FilterCase, municipalitiesSelected:string[])=>(!municipalitiesSelected.length||municipalitiesSelected.some(number=>number==='UNKNOWN'?!(c.municipalities?.length):c.municipalities?.some(m=>m.number===number)));

import { ratioForMode, classifyForMode, isDeviationForMode } from './comparison';
type SelectionCase = FilterCase & { case_id:string; start_gid:string; end_gid:string; severity_band:string; otp_60_length_ratio:number|null; details?:Record<string,string|number|null> };
export const lengthRanges = [
    {label:"OTP minst 20 % kortare",min:0,max:0.8},
    {label:"OTP 5–20 % kortare",min:0.8,max:0.95},
    {label:"Ungefär samma längd (±5 %)",min:0.95,max:1.05},
    {label:"OTP 5–20 % längre",min:1.05,max:1.2},
    {label:"OTP 20–50 % längre",min:1.2,max:1.5},
    {label:"OTP 50–100 % längre",min:1.5,max:2},
    {label:"OTP 2–3 gånger så lång",min:2,max:3},
    {label:"OTP mer än 3 gånger så lång",min:3,max:Infinity}
  ];
export const lengthMatches=(c:SelectionCase,lengthRange:number|null,comparisonMode:'distance'|'time')=>{
    if(lengthRange===null)return true;
    const range=lengthRanges[lengthRange];
    const ratio=ratioForMode(c,comparisonMode);
    return Boolean(range&&typeof ratio==="number"&&Number.isFinite(ratio)&&ratio>0&&ratio>=range.min&&ratio<range.max);
  };
export type CaseFilters = { clusterId:string|null; clusterIds:ReadonlySet<string>; municipalitiesSelected:string[]; stopAreaSelected:string; deviationsOnly:boolean; addFilter:'all'|'yes'|'no'|'unknown'; qualityFilter:string; lengthRange:number|null; comparableOnly:boolean; filter:string; comparisonMode:'distance'|'time'; caseQuery:string };
export function matchesCase(c:SelectionCase,f:CaseFilters):boolean {
  return (!f.clusterId||f.clusterIds.has(c.case_id))&&municipalityMatches(c,f.municipalitiesSelected)&&stopAreaMatches(c,f.stopAreaSelected)&&(!f.deviationsOnly||isDeviationForMode(c,f.comparisonMode))&&addMatches(c,f.addFilter)&&qualityMatches(c,f.qualityFilter)&&lengthMatches(c,f.lengthRange,f.comparisonMode)&&(!f.comparableOnly||isComparable(c))&&(f.filter==='ALL'||classifyForMode(c,f.comparisonMode)===f.filter)&&(!f.caseQuery.trim()||[c.start_gid,c.end_gid,c.case_id].some(v=>String(v??"").toLocaleLowerCase("sv").includes(f.caseQuery.trim().toLocaleLowerCase("sv"))));
}
