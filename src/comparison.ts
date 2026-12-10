type Case = { severity_band: string; otp_60_length_ratio: number|null; details?: Record<string,string|number|null> };

export const metricForRaw=(raw:unknown):number|null=>{if(raw===null||raw===undefined||raw==='')return null;const n=Number(raw);return Number.isFinite(n)&&n>=0?n:null;};

export const ratioForMode=(c:Case,mode:'distance'|'time'):number|null=>{
    if(mode==='distance')return c.otp_60_length_ratio;
    const g=metricForRaw(c.details?.duration_seconds),o=metricForRaw(c.details?.otp_duration_s);
    return g!==null&&o!==null&&g>0&&o>0?o/g:null;
  };

export const classifyForMode=(c:Case,mode:'distance'|'time')=>{if(mode==='distance')return c.severity_band;if(c.severity_band==='NOT_ELIGIBLE'||c.severity_band==='NO_ROUTE')return c.severity_band;const g=metricForRaw(c.details?.duration_seconds),o=metricForRaw(c.details?.otp_duration_s);if(g===null||o===null||g<=0||o<=0)return 'OTHER';const ratio=o/g;return ratio<.5?'VERY_SHORT':ratio<.75?'MODERATELY_SHORT':ratio<.9?'SLIGHTLY_SHORT':ratio<=1.1?'SIMILAR':'LONGER';};

export const isDeviationForMode=(c:Case,mode:'distance'|'time')=>['LONGER','MODERATELY_SHORT','VERY_SHORT'].includes(classifyForMode(c,mode));
