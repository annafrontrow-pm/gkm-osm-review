import { ratioForMode, isDeviationForMode } from './comparison';
type PopulationCase = { quality_category?:string; contains_add?:boolean|null };
export function populationStats(cases:readonly PopulationCase[]) {
    const counts = Object.fromEntries(
      ["HIGH_GEOMETRY_AGREEMENT","PARTIAL_GEOMETRY_AGREEMENT","LOW_GEOMETRY_AGREEMENT","TIME_ONLY_NO_GKM_GEOMETRY","NO_CURRENT_ENDPOINTS","NO_OSM_ROUTE","GEOMETRY_NOT_COMPARABLE"].map(value=>({value})).map(o=>[
        o.value, cases.filter(c=>c.quality_category===o.value).length
      ])
    );
    const total = cases.length;
    const comparable = (counts.HIGH_GEOMETRY_AGREEMENT||0)
      +(counts.PARTIAL_GEOMETRY_AGREEMENT||0)
      +(counts.LOW_GEOMETRY_AGREEMENT||0);

    const addCounts = {
      yes: cases.filter(c=>c.contains_add===true).length,
      no: cases.filter(c=>c.contains_add===false).length,
      unknown: cases.filter(c=>c.contains_add==null).length
    };
    const addAgreement = (status:boolean) => {
      const subset = cases.filter(c=>c.contains_add===status);
      const high = subset.filter(c=>c.quality_category==="HIGH_GEOMETRY_AGREEMENT").length;
      const partial = subset.filter(c=>c.quality_category==="PARTIAL_GEOMETRY_AGREEMENT").length;
      const low = subset.filter(c=>c.quality_category==="LOW_GEOMETRY_AGREEMENT").length;
      return {high,partial,low,total:high+partial+low};
    };
    const withAdd = addAgreement(true);
    const withoutAdd = addAgreement(false);

    return {counts,total,comparable,addCounts,withAdd,withoutAdd};
}

export function municipalityOverview(cases:readonly (PopulationCase & {municipalities?:Array<{name:string;number:string}>})[],municipalityMinCount:number,municipalitySort:'low'|'high'|'partial'|'total'|'name'|'add'|'addUnknown') {
    const municipalityStats = new globalThis.Map<string,{
      name:string;number:string;total:number;comparable:number;high:number;partial:number;low:number;addYes:number;addNo:number;addUnknown:number;addComparable:number;addLow:number;noAddComparable:number;noAddLow:number
    }>();
    for (const c of cases) {
      const names = [...new Set((c.municipalities||[]).map(m=>m.name).filter(Boolean))];
      for (const name of names.length ? names : ["Okänd kommun"]) {
        const number = c.municipalities?.find(m=>m.name===name)?.number ?? "UNKNOWN";
        const row = municipalityStats.get(name) || {
          name,number,total:0,comparable:0,high:0,partial:0,low:0,addYes:0,addNo:0,addUnknown:0,addComparable:0,addLow:0,noAddComparable:0,noAddLow:0
        };
        row.total++;
        if(c.contains_add===true) row.addYes++;
        else if(c.contains_add===false) row.addNo++;
        else row.addUnknown++;
        if (c.quality_category==="HIGH_GEOMETRY_AGREEMENT") {
          row.high++;row.comparable++;
        } else if (c.quality_category==="PARTIAL_GEOMETRY_AGREEMENT") {
          row.partial++;row.comparable++;
        } else if (c.quality_category==="LOW_GEOMETRY_AGREEMENT") {
          row.low++;row.comparable++;
        }
        if (
          c.quality_category==="HIGH_GEOMETRY_AGREEMENT" ||
          c.quality_category==="PARTIAL_GEOMETRY_AGREEMENT" ||
          c.quality_category==="LOW_GEOMETRY_AGREEMENT"
        ) {
          if (c.contains_add===true) {
            row.addComparable++;
            if(c.quality_category==="LOW_GEOMETRY_AGREEMENT") row.addLow++;
          } else if(c.contains_add===false) {
            row.noAddComparable++;
            if(c.quality_category==="LOW_GEOMETRY_AGREEMENT") row.noAddLow++;
          }
        }
        municipalityStats.set(name,row);
      }
    }
    const municipalityRows = [...municipalityStats.values()]
      .filter(r=>r.name!=="Okänd kommun" && r.comparable>=municipalityMinCount)
      .sort((a,b)=>{
        if(municipalitySort==="name") return a.name.localeCompare(b.name,"sv");
        if(municipalitySort==="total") return b.total-a.total;
        if(municipalitySort==="add")
          return b.addYes/Math.max(b.total,1)-a.addYes/Math.max(a.total,1) || b.total-a.total;
        if(municipalitySort==="addUnknown")
          return b.addUnknown/Math.max(b.total,1)-a.addUnknown/Math.max(a.total,1) || b.total-a.total;
        const numerator = (r:typeof a) =>
          municipalitySort==="high"?r.high:municipalitySort==="partial"?r.partial:r.low;
        const difference = numerator(b)/Math.max(b.comparable,1)
          -numerator(a)/Math.max(a.comparable,1);
        return difference || b.comparable-a.comparable;
      });
    return {municipalityStats,municipalityRows};
}

export function stopAreaOverview(cases:readonly {severity_band:string;otp_60_length_ratio:number|null;details?:Record<string,string|number|null>;stop_areas?:Array<{gid:string;name:string|null}>;municipalities?:Array<{name:string}>}[],comparisonMode:'distance'|'time',stopAreaMinCount:number,stopAreaSort:'name'|'total'|'share'|'deviations') {
    const stopAreaStats = new globalThis.Map<string,{gid:string;name:string|null;total:number;deviations:number;municipalities:Set<string>}>();
    for(const c of cases){
      for(const area of c.stop_areas??[]){
        const row=stopAreaStats.get(area.gid)??{gid:area.gid,name:area.name,total:0,deviations:0,municipalities:new Set<string>()};
        if(!row.name&&area.name)row.name=area.name;
        row.total++;
        if(isDeviationForMode(c,comparisonMode))row.deviations++;
        for(const m of c.municipalities??[])row.municipalities.add(m.name);
        stopAreaStats.set(area.gid,row);
      }
    }
    const stopAreaRows=[...stopAreaStats.values()].filter(r=>r.total>=stopAreaMinCount).sort((a,b)=>{
      if(stopAreaSort==='name')return (a.name??a.gid).localeCompare(b.name??b.gid,'sv');
      if(stopAreaSort==='total')return b.total-a.total||a.gid.localeCompare(b.gid);
      if(stopAreaSort==='share')return b.deviations/b.total-a.deviations/a.total||b.deviations-a.deviations;
      return b.deviations-a.deviations||b.total-a.total;
    });
    return {stopAreaStats,stopAreaRows};
}

export function ratioOverview(cases:readonly (PopulationCase & {severity_band:string;otp_60_length_ratio:number|null;details?:Record<string,string|number|null>})[],comparisonMode:'distance'|'time',categories:readonly {key:string;label:string;color:string}[]) {
    const lengthCases = cases.filter(c =>
      categories.some(category => category.key === c.quality_category) &&
      typeof ratioForMode(c,comparisonMode) === "number" &&
      Number.isFinite(ratioForMode(c,comparisonMode)) &&
      (ratioForMode(c,comparisonMode) as number) > 0
    );
    const lengthValues = lengthCases
      .map(c => ratioForMode(c,comparisonMode) as number)
      .sort((a,b) => a-b);
    const lengthPercentile = (p:number) =>
      lengthValues.length
        ? lengthValues[Math.round((lengthValues.length-1)*p)]
        : null;
    const lengthBins = [
      {label:`OTP minst 20 % ${comparisonMode==='distance'?'kortare':'snabbare'}`, min:0, max:0.8},
      {label:`OTP 5–20 % ${comparisonMode==='distance'?'kortare':'snabbare'}`, min:0.8, max:0.95},
      {label:`Ungefär samma ${comparisonMode==='distance'?'längd':'tid'} (±5 %)`, min:0.95, max:1.05},
      {label:`OTP 5–20 % ${comparisonMode==='distance'?'längre':'långsammare'}`, min:1.05, max:1.2},
      {label:`OTP 20–50 % ${comparisonMode==='distance'?'längre':'långsammare'}`, min:1.2, max:1.5},
      {label:`OTP 50–100 % ${comparisonMode==='distance'?'längre':'långsammare'}`, min:1.5, max:2},
      {label:`OTP 2–3 gånger så ${comparisonMode==='distance'?'lång':'långsam'}`, min:2, max:3},
      {label:`OTP mer än 3 gånger så ${comparisonMode==='distance'?'lång':'långsam'}`, min:3, max:Infinity}
    ].map(bin => {
      const subset = lengthCases.filter(c =>
        (ratioForMode(c,comparisonMode) as number)>=bin.min &&
        (ratioForMode(c,comparisonMode) as number)<bin.max
      );
      return {
        ...bin,
        total:subset.length,
        counts:categories.map(category=>({
          ...category,
          count:subset.filter(c=>c.quality_category===category.key).length
        }))
      };
    });
    const maxLengthBin = Math.max(1,...lengthBins.map(bin=>bin.total));
    return {lengthCases,lengthValues,lengthPercentile,lengthBins,maxLengthBin};
}

import { matchesCase, type CaseFilters } from './filters';
export type OverviewSelection = {
    quality?: string;
    municipality?: string;
    stopArea?: string;
    deviationsOnly?: boolean;
    comparison?: 'distance'|'time';
    add?: 'all'|'yes'|'no'|'unknown';
    length?: number|null;
    comparable?: boolean;
  };
export function overviewFilters(selection:OverviewSelection,comparisonMode:'distance'|'time'):CaseFilters {
 return {qualityFilter:selection.quality??'ALL',addFilter:selection.add??'all',lengthRange:selection.length??null,comparableOnly:selection.comparable??false,municipalitiesSelected:selection.municipality?[selection.municipality]:[],stopAreaSelected:selection.stopArea??'',deviationsOnly:selection.deviationsOnly??false,comparisonMode:selection.comparison??comparisonMode,filter:'ALL',clusterId:'',clusterIds:new Set<string>(),caseQuery:''};
}
