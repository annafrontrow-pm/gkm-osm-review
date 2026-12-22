import type {ReviewStorage} from './memoryReviewStorage';
import {getReviewSafety} from './reviewSafety';
import {gkmEndpointHints, missingGkmEndpoints} from './gkmEndpointHints';
import {ReviewInventory} from './ReviewInventory';
import {useReviewCollection} from './useReviewCollection';
import type {SharedReviewSession} from './sharedReviewSession';
import {queueKey,reviewsKey,validEntry,validCaseReview} from './legacyReviewInventory';
import { createPortal } from 'react-dom';
import {routeOsmFiles} from './routeOsmFiles';
import {loadOsmFiles} from './loadOsmFiles';
import {groupQueue} from './queueGroups';
import {nearestOsmNode,anchorColor} from './osmNodeSnap';
import {osmNodeMarkers} from './osmNodeMarkers';
import {areaExportSelection} from './areaExportSelection';
import {mapColors} from './mapColors';
import {uniqueAreaStopPoints, stopMarkerLabel} from './areaStopPoints';
import {dismissOtherCorridors} from './areaBulkDecisions';
import {createAreaAnalysisGuard} from './areaAnalysisGuard';
import {areaOsmFile} from './areaOsmFiles';
import {approveArea,invalidateAreaApprovals,invalidateChangedGeometry,corridorTags,invalidateChangedTags,migrateLegacyApprovals,isExportable,selectedApprovals,exportSnapshotIsCurrent,reopenAreaApproval,type QueueEntry} from './reviewQueue';
import {readAreaReview,saveAreaReview} from './areaReviewStorage';
import {readSharedAreaReview,saveSharedAreaReview} from './sharedAreaReviewStorage';
import { previewMerge, mergeAnchors, captureMergeSnapshot, undoMerge, mergedDecisions, type MergeSnapshot } from './reviewMerge';
import { findAreaCrossings } from './areaCrossings';
import { verifyOsmWay, verifyReviewTags } from './osmVerification';
import { generateOsmChange, requiredWayIds, type VerifiedWay } from './osmChange';
import { topologyErrors } from './areaTopology';
import { populationStats, municipalityOverview, stopAreaOverview, ratioOverview, overviewFilters, type OverviewSelection } from './overview';
import { lengthRanges, lengthMatches as lengthMatchesFilter, matchesCase, isComparable as isComparableFilter, qualityMatches as qualityMatchesFilter, addMatches as addMatchesFilter, stopAreaMatches as stopAreaMatchesFilter, municipalityMatches as municipalityMatchesFilter } from './filters';
import { ratioForMode, classifyForMode, isDeviationForMode } from './comparison';
import { Fragment, useEffect, useMemo, useRef, useState } from 'react';
import OLMap from 'ol/Map';
import View from 'ol/View';
import TileLayer from 'ol/layer/Tile';
import VectorLayer from 'ol/layer/Vector';
import VectorSource from 'ol/source/Vector';
import OSM from 'ol/source/OSM';
import XYZ from 'ol/source/XYZ';
import TileWMS from 'ol/source/TileWMS';
import GeoJSON from 'ol/format/GeoJSON';
import { Circle as CircleStyle, Fill, Stroke, Style, Text } from 'ol/style';
import Overlay from 'ol/Overlay';
import Draw from 'ol/interaction/Draw';
import Modify from 'ol/interaction/Modify';
import Snap from 'ol/interaction/Snap';
import LineString from 'ol/geom/LineString';
import Point from 'ol/geom/Point';
import { fromLonLat, toLonLat } from 'ol/proj';
import { getDistance, getLength as getGeographicLength } from 'ol/sphere';
import Feature from 'ol/Feature';
import MultiLineString from 'ol/geom/MultiLineString';
import { findOsmCandidates, type OsmCandidate } from './osmCandidateAnalysis';
import { buildAreaNetwork } from './areaNetwork';
import { buildCandidateCorridors } from './areaCandidateCorridors';
import { createEmpty, extend, isEmpty } from 'ol/extent';
import { defaults as defaultControls } from 'ol/control/defaults';
function ClusterHelp(){
  const dialog=useRef<HTMLDialogElement>(null);
  const trigger=useRef<HTMLButtonElement>(null);
  function open(){
    const d=dialog.current;
    if(!d||d.open)return;
    const rect=trigger.current!.getBoundingClientRect();
    const width=Math.min(340,window.innerWidth-24);
    d.style.width=width+'px';
    d.style.left=Math.max(12,Math.min(rect.right+12,window.innerWidth-width-12))+'px';
    d.style.top=Math.max(12,Math.min(rect.top,window.innerHeight-440))+'px';
    d.showModal();
  }
  return <>
    <button ref={trigger} type="button" aria-label="Vad är ett granskningskluster?" aria-haspopup="dialog" onClick={open} style={{padding:2,border:0,background:"transparent",color:"inherit",cursor:"pointer",display:"inline-flex"}}>
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 11v6M12 7v1"/></svg>
    </button>
    <dialog ref={dialog} aria-labelledby="cluster-help-title" onClose={()=>trigger.current?.focus()} onClick={e=>{if(e.target===e.currentTarget){const r=e.currentTarget.getBoundingClientRect();if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)e.currentTarget.close();}}} style={{position:"fixed",margin:0,padding:16,boxSizing:"border-box",maxHeight:"calc(100vh - 24px)",overflow:"auto",border:"1px solid #d0d5dd",borderRadius:12,background:"#fff",color:"#344054",boxShadow:"0 8px 24px #10182826",fontSize:14,lineHeight:1.5}}>
      <div style={{display:"flex",alignItems:"flex-start",justifyContent:"space-between",gap:12}}>
        <h3 id="cluster-help-title" style={{fontSize:14,margin:0,color:"#101828"}}>Vad är ett granskningskluster?</h3>
        <button type="button" aria-label="Stäng information" onClick={()=>dialog.current?.close()} style={{border:0,background:"transparent",padding:2,cursor:"pointer",fontSize:18,lineHeight:1}}>×</button>
      </div>
  <p style={{fontSize:14,lineHeight:1.5,margin:"12px 0 0"}}>Ett granskningskluster grupperar gånglänkar där OTP:s gångväg är mer än 25 % kortare än GKM:s och där gånglänkarna har gemensamma hållplatslägen, direkt eller indirekt.</p>
  <p style={{fontSize:14,lineHeight:1.5,margin:"12px 0 0"}}>Syftet är att underlätta samlad granskning av relaterade avvikelser. Klustren kan innehålla flera olika bakomliggande problem och utgör inte verifierade fel i gångnätet. Klustren är sorterade efter största längdskillnad i meter.</p>
  <p style={{fontSize:14,lineHeight:1.5,margin:"12px 0 0"}}><strong>Fall:</strong> Antal riktade gånglänkar. Båda riktningarna kan räknas separat.</p>
  <p style={{fontSize:14,lineHeight:1.5,margin:"12px 0 0"}}><strong>ADD:</strong> Antal fall med geografisk koppling till ADD-geometri i GKM. Kopplingen visar inte att ADD-länken orsakat avvikelsen.</p>
  <p style={{fontSize:14,lineHeight:1.5,margin:"12px 0 0"}}><strong>Max:</strong> Största längdskillnaden i meter inom klustret.</p>
    </dialog>
  </>;
}

type FeatureCollection = { type: 'FeatureCollection'; features: Array<{ properties?: Record<string, unknown> | null; [key: string]: unknown }> };

type Case = { quality_category?: string; case_id: string; grid_cell: string; severity_band: string; start_gid: string; end_gid: string; related_directed_links: number; otp_60_length_ratio: number|null; details?: Record<string,string|number|null>; contains_add?: boolean|null; municipalities?: Array<{number:string;name:string}>; stop_areas?: Array<{gid:string;name:string|null}> };
type Cluster = { cluster_id:string; directed_cases:number; add_cases:number; no_add_cases:number; max_saved_m:number; case_ids:string[] };
type Review = { decision: string; reason: string; comment: string; reviewer: string };
type OsmQueueEntry = QueueEntry;
type Data = { cases: Case[]; gkm: FeatureCollection; otp: FeatureCollection; add?: FeatureCollection; stop_points?: FeatureCollection; category_counts?: Record<string,number> };
const categoryOptions = [{value:'ALL',label:'Alla gånglänkar'},{value:'SIMILAR',label:'Likvärdig längd (±10 %)'},{value:'SLIGHTLY_SHORT',label:'OTP 10–25 % kortare'},{value:'MODERATELY_SHORT',label:'OTP 25–50 % kortare'},{value:'VERY_SHORT',label:'OTP över 50 % kortare'},{value:'LONGER',label:'OTP över 10 % längre'},{value:'NO_ROUTE',label:'Ingen OTP-rutt'},{value:'NOT_ELIGIBLE',label:'Saknar aktuella hållplatslägen'},{value:'OTHER',label:'Övriga/ej jämförbara'}];
const qualityOptions = [
  {value:'ALL',label:'Alla kvalitetskategorier'},
  {value:'HIGH_GEOMETRY_AGREEMENT',label:'Hög geometrisk överensstämmelse'},
  {value:'PARTIAL_GEOMETRY_AGREEMENT',label:'Partiell geometrisk överensstämmelse'},
  {value:'LOW_GEOMETRY_AGREEMENT',label:'Låg geometrisk överensstämmelse'},
  {value:'TIME_ONLY_NO_GKM_GEOMETRY',label:'Endast GKM-tid, ingen geometri'},
  {value:'NO_CURRENT_ENDPOINTS',label:'Saknar aktuella hållplatslägen'},
  {value:'NO_OSM_ROUTE',label:'Ingen OTP-rutt'},
  {value:'GEOMETRY_NOT_COMPARABLE',label:'Geometri ej jämförbar'}
];
const decisions = [{value:'OTP_ACCEPTABLE',label:'OTP-vägen är acceptabel'}, {value:'PRESERVE_GKM_ROUTE',label:'GKM:s vägval behöver bevaras'}, {value:'UNCERTAIN',label:'Osäkert, behöver undersökas'}];
const reasons = ['','SURFACE','STAIRS','SLOPE','OBSTACLE','ACCESSIBILITY','OUTDATED_GKM','OTHER','UNKNOWN'];
function csvCell(value: string) { return '"' + value.replaceAll('"','""') + '"'; }
function exportCsv(cases: Case[], reviews: Record<string,Review>) {
  const header = ['case_id','start_gid','end_gid','grid_cell','review_decision','reason_category','comment','reviewer'];
  const lines = [header.join(';'), ...cases.filter(c=>reviews[c.case_id]?.decision).map(c=>{
    const r = reviews[c.case_id];
    return [c.case_id,c.start_gid,c.end_gid,c.grid_cell,r.decision,r.reason,r.comment,r.reviewer].map(x=>csvCell(String(x ?? ''))).join(';');
  })];
  const blob = new Blob(['\\uFEFF'+lines.join('\\r\\n')],{type:'text/csv;charset=utf-8'});
  const url = URL.createObjectURL(blob); const link = document.createElement('a'); link.href=url; link.download='walk_review_decisions.csv'; link.click(); URL.revokeObjectURL(url);
}
export default function App({sharedSession,reviewStorage=localStorage,guestMode=false}:{sharedSession?:SharedReviewSession;reviewStorage?:ReviewStorage;guestMode?:boolean} = {}) {
  const [initialWorkspace]=useState(()=>{if(guestMode)return {};try{return JSON.parse(localStorage.getItem('gkm-workspace-v1')??'{}')??{};}catch{return {};}});
  const restoredAnalysisRef=useRef(false);
  const mapScopeRef=useRef<string|null>(null);
  const [initialMapPosition]=useState(()=>{try{return JSON.parse(localStorage.getItem('gkm-map-position-v1')??'null');}catch{return null;}});
  const mapNode = useRef<HTMLDivElement>(null);
  const mapRef = useRef<OLMap|null>(null);
  const [streetMenu,setStreetMenu]=useState<{x:number;y:number;href:string}|null>(null);
  useEffect(()=>{
    if(!streetMenu)return;
    const dismiss=(event:PointerEvent)=>{if(!(event.target instanceof Element)||!event.target.closest('[data-street-menu]'))setStreetMenu(null);};
    const escape=(event:KeyboardEvent)=>{if(event.key==='Escape')setStreetMenu(null);};
    window.addEventListener('pointerdown',dismiss);
    window.addEventListener('keydown',escape);
    return ()=>{window.removeEventListener('pointerdown',dismiss);window.removeEventListener('keydown',escape);};
  },[streetMenu]);
  const baseLayerRef = useRef<TileLayer<OSM|XYZ|TileWMS>|null>(null);
  const [baseMap,setBaseMap] = useState<'osm'|'aerial'|'lm-topo'|'lm-topo-muted'|'lm-ortho16'|'lm-ortho16-text'|'lm-ortho25'>(()=>{
    try{
      const saved=localStorage.getItem('gkm-basemap-v1');
      return saved==='aerial'||saved==='lm-topo'||saved==='lm-topo-muted'||saved==='lm-ortho16'||saved==='lm-ortho16-text'||saved==='lm-ortho25'?saved:'osm';
    }catch{return 'osm';}
  });
  useEffect(()=>{try{localStorage.setItem('gkm-basemap-v1',baseMap);}catch(error){console.error('Kunde inte spara bakgrundskarta',error);}},[baseMap]);
  const [activeView,setActiveView] = useState<'overview'|'map'|'queue'>(initialWorkspace.activeView==='queue'||initialWorkspace.activeView==='overview'?initialWorkspace.activeView:'map');
  const [stopAreaMinCount,setStopAreaMinCount] = useState(0);
  const [stopAreaSort,setStopAreaSort] = useState<'deviations'|'share'|'total'|'name'>('deviations');
  const [stopAreaSelected,setStopAreaSelected] = useState<string>(initialWorkspace.area??'');
  const [sidebarPerspective,setSidebarPerspective] = useState<'routes'|'areas'>(initialWorkspace.perspective==='areas'?'areas':'routes');
  const [areaQuery,setAreaQuery] = useState('');
  const [areaDeviationOnly,setAreaDeviationOnly] = useState(false);
  const [deviationsOnly,setDeviationsOnly] = useState(false);
  const [municipalityMinCount,setMunicipalityMinCount] = useState(100);
  const [municipalitySort,setMunicipalitySort] = useState<'low'|'high'|'partial'|'total'|'name'|'add'|'addUnknown'>('low');

  const osmCandidateSource = useRef(new VectorSource<Feature<LineString>>());
  const divergenceSource = useRef(new VectorSource());
  const divergenceSegmentSource = useRef(new VectorSource());
  const provisionalGapSource = useRef(new VectorSource());
  const osmConnectionSource = useRef(new VectorSource());
  const connectedProposalSource = useRef(new VectorSource<Feature<LineString>>());
  const routeDraftAnchors=useRef<Feature<Point>[]>([]);
  const connectedDraftCandidateRef = useRef<string|null>(null);
  const osmAnchorSource = useRef(new VectorSource<Feature<Point>>());
  const osmAnchorModifyRef = useRef<Modify|null>(null);
  const osmAnchorSnapRef = useRef<Snap|null>(null);
  const osmWalkwaySource = useRef(new VectorSource<Feature<LineString>>());
  const osmCrossingSource = useRef(new VectorSource<Feature<LineString>>());
  const osmNodeSource=useRef(new VectorSource<Feature<Point>>());
  const osmNodeLayerRef=useRef<VectorLayer<VectorSource<Feature<Point>>>|null>(null);
  const [showOsmNodes,setShowOsmNodes]=useState(false);
  const [osmWalkwayStatus,setOsmWalkwayStatus] = useState('');
  const [editingOsmAnchors,setEditingOsmAnchors] = useState(false);
  const [anchorRevision,setAnchorRevision] = useState(0);
  const [showOsmConnections,setShowOsmConnections] = useState(true);
  const [provisionalGaps,setProvisionalGaps] = useState<FeatureCollection|null>(null);
  const [provisionalGapsError,setProvisionalGapsError] = useState('');
  const [divergenceSegments,setDivergenceSegments] = useState<FeatureCollection|null>(null);
  const [divergenceSegmentsError,setDivergenceSegmentsError] = useState('');
  const [divergenceData,setDivergenceData] = useState<FeatureCollection|null>(null);
  const [divergenceError,setDivergenceError] = useState('');
  const [selectedDivergences,setSelectedDivergences] = useState<Array<{id:string; affectedPairs:number; segmentInstances:number; medianLength:number|null; maxDistance:number|null}>>([]);
  const [showDivergences,setShowDivergences] = useState(true);
  const [highlightedDivergence,setHighlightedDivergence] = useState<string|null>(null);
  const highlightedDivergenceRef = useRef<string|null>(null);
  highlightedDivergenceRef.current = highlightedDivergence;
  const [osmCandidates,setOsmCandidates] = useState<OsmCandidate[]>([]);
  const [activeOsmCandidate,setActiveOsmCandidate] = useState<number|null>(null);
  const [draftAreaCorridor,setDraftAreaCorridor] = useState<number|null>(null);
  const draftAreaCorridorRef = useRef<number|null>(null);
  const rejectedAreaAnchorsRef=useRef<Record<number,number[][]>>({});
  const [mergedAway,setMergedAway]=useState<Record<number,number>>({});
  const areaStorageRef=useRef<{area:string;signature:string}|null>(null);
  const areaDraftsRef = useRef<Record<number,{coordinates:number[][];anchors:Array<{coordinates:number[];endpoint:number;wayId:string;nodeId:string|null;suggestedWayId?:string}>;highway?:string;surface?:string}>>({});
  const [areaCorridorDecisions,setAreaCorridorDecisions] = useState<Record<number,'keep'|'reject'>>({});
  const [showRejectedCorridors,setShowRejectedCorridors] = useState(false);
  const [bulkDismissed,setBulkDismissed]=useState<number[]>([]);
  const [osmAnalysisBusy,setOsmAnalysisBusy] = useState(false);
  const areaAnalysisGuard=useRef(createAreaAnalysisGuard());
  const [osmAnalysisSummary,setOsmAnalysisSummary] = useState('');
  const osmDraftSource = useRef(new VectorSource<Feature<LineString>>());
  const osmDrawRef = useRef<Draw|null>(null);
  const osmModifyRef = useRef<Modify|null>(null);
  const osmSnapRef = useRef<Snap|null>(null);
  const [osmEditMode,setOsmEditMode] = useState<'idle'|'draw'|'modify'>('idle');
  const [osmDraftCount,setOsmDraftCount] = useState(0);
  const [areaTagRevision,setAreaTagRevision]=useState(0);
  const [osmHighway,setOsmHighway] = useState('footway');
  const [osmSurface,setOsmSurface] = useState('');
  const [osmNote,setOsmNote] = useState('');
  const [osmStatus,setOsmStatus] = useState('');
  const [areaRestoreError,setAreaRestoreError] = useState('');
  const [approvalErrorRevision,setApprovalErrorRevision] = useState(0);
  const approvalErrorRef = useRef<HTMLDivElement>(null);
  const approvalBlocked = osmStatus.startsWith('Förslaget kan inte godkännas:');
  useEffect(()=>{
    if(approvalBlocked){
      approvalErrorRef.current?.focus({preventScroll:true});
      approvalErrorRef.current?.scrollIntoView({block:'nearest'});
    }
  },[approvalBlocked,approvalErrorRevision]);
  const [osmQueue,setOsmQueue,queueStorageError]=useReviewCollection(queueKey,validEntry,migrateLegacyApprovals,sharedSession?{session:sharedSession,recordType:'queue_entry'}:undefined,reviewStorage);
  const osmQueueRef=useRef(osmQueue);
  osmQueueRef.current=osmQueue;
  const exportBusyRef=useRef(false);
  const [pendingAreaOpen,setPendingAreaOpen]=useState<string|null>(null);
  const [pendingRouteOpen,setPendingRouteOpen]=useState<string|null>(null);
  const [queueOpenError,setQueueOpenError]=useState('');
  const [queueExportStatus,setQueueExportStatus]=useState('');
  const [osmQueueFilter,setOsmQueueFilter] = useState<'all'|'draft'|'approved'|'rejected'|'stale'>('all');
  const [osmExportSelection,setOsmExportSelection] = useState<string[]>([]);
  const saveOsmQueueEntry=(status:OsmQueueEntry['status'])=>{
    if(guestMode)return;
    if(queueStorageError){setOsmStatus(queueStorageError);return;}
    const candidateId=highlightedDivergence;
    const geometry=osmDraftSource.current.getFeatures()[0]?.getGeometry();
    if(!candidateId||!geometry||geometry.getCoordinates().length<2){setOsmStatus('Välj en kandidat och skapa ett redigerbart förslag först.');return;}
    if(connectedDraftCandidateRef.current&&connectedDraftCandidateRef.current!==candidateId){
      setOsmStatus('Välj utkastets ursprungliga kandidat innan du sparar.');return;
    }
    const anchors=connectedDraftCandidateRef.current===candidateId
      ? osmAnchorSource.current.getFeatures().map(f=>({
          endpoint:Number(f.get('endpoint_index')),
          wayId:String(f.get('osm_way_id')??''),
          position:[...(f.getGeometry()?.getCoordinates()??[])],
          nodeId:f.get('existing_node_id')==null?undefined:String(f.get('existing_node_id'))
        })).sort((a,b)=>a.endpoint-b.endpoint)
      : [];
    if(status==='approved'){
      const errors=topologyErrors(geometry,anchors,(_,wayId)=>{
        const way=osmWalkwaySource.current.getFeatures().find(f=>String(f.get('osm_way_id'))===wayId);
        return way?{geometry:way.getGeometry(),ids:way.get('osm_node_ids')}:undefined;
      });
      if(errors.length){setOsmStatus('Förslaget kan inte godkännas: '+errors.join(' '));return;}
    }
    setOsmQueue(previous=>({...previous,[candidateId]:{
      status,caseId:selected,note:osmNote,updatedAt:new Date().toISOString(),
      coordinates:geometry.getCoordinates().map(c=>[...c]),highway:osmHighway,surface:osmSurface,anchors
    }}));
    setOsmStatus(sharedSession?'Förslag '+candidateId+' uppdaterat. Kontrollera sparstatus.':'Förslag '+candidateId+' sparat lokalt.');
  };
  const restoreOsmQueueEntry=(candidateId:string)=>{
    const entry=osmQueue[candidateId];
    if(!entry||!Array.isArray(entry.coordinates)||entry.coordinates.length<2){setOsmStatus('Sparat förslag saknar giltig geometri.');return;}
    osmDraftSource.current.clear();
    osmDraftSource.current.addFeature(new Feature(new LineString(entry.coordinates)));
    osmAnchorSource.current.clear();
    for(const a of entry.anchors??[]){
      const point=new Feature(new Point([...a.position]));
      point.set('endpoint_index',a.endpoint);
      point.set('osm_way_id',a.wayId);
      point.set('existing_node_id',a.nodeId??null);
      osmAnchorSource.current.addFeature(point);
    }
    routeDraftAnchors.current=osmAnchorSource.current.getFeatures();
    connectedDraftCandidateRef.current=entry.anchors?.length?candidateId:null;
    setAnchorRevision(n=>n+1);
    setHighlightedDivergence(candidateId);
    setEditingOsmAnchors(false);
    setOsmDraftCount(1);
    setOsmEditMode('idle');
    setOsmHighway(entry.highway);
    setOsmSurface(entry.surface);
    setOsmNote(entry.note);
    setOsmStatus('Förslag '+candidateId+' återställt. Välj redigeringsläge för att ändra geometrin.');
  };
  const gkmSource = useRef(new VectorSource()); const otpSource = useRef(new VectorSource()); const addSource = useRef(new VectorSource()); const stopSource = useRef(new VectorSource());
  const activeOsmCandidateRef=useRef<number|null>(null);
  const osmDraftCountRef=useRef(0);
  const osmEditModeRef=useRef<'idle'|'draw'|'modify'>('idle');
  const selectedRef = useRef(''); const clusterModeRef = useRef(false);
  const popupNode = useRef<HTMLDivElement>(null);
  const [pointInfo,setPointInfo] = useState<{id:string;role:string;gkmEndpoint?:boolean}|null>(null);
  const [inspected,setInspected] = useState<'stop'|'gkm'|'otp'|null>(null);
  const [clusters,setClusters] = useState<Cluster[]>([]); const [clusterId,setClusterId] = useState(''); const [showClusterAll,setShowClusterAll]= useState(true);
  const [reviewPanelOpen,setReviewPanelOpen] = useState(true); const [data,setData] = useState<Data|null>(null); const [error,setError] = useState('');
  const [selected,setSelected] = useState('');
  const [reviews,setReviews,reviewStorageError]=useReviewCollection(reviewsKey,validCaseReview,undefined,sharedSession?{session:sharedSession,recordType:'case_review'}:undefined,reviewStorage);
  activeOsmCandidateRef.current=activeOsmCandidate;
  osmDraftCountRef.current=osmDraftCount;osmEditModeRef.current=osmEditMode;
  selectedRef.current=selected; clusterModeRef.current=Boolean(clusterId&&showClusterAll);
  const [visibleLimit,setVisibleLimit] = useState(150);
  const [copiedId,setCopiedId] = useState("");
  const [caseQuery,setCaseQuery] = useState("");
  const [stopPointFilter,setStopPointFilter] = useState<{area:string;id:string}|null>(null);
  const [candidateSearchMessage,setCandidateSearchMessage] = useState('');
  const [lengthRange,setLengthRange] = useState<number|null>(null);
  const [qualityFilter,setQualityFilter] = useState('ALL'); const [filter,setFilter] = useState('ALL'); const [municipalitiesSelected,setMunicipalitiesSelected] = useState<string[]>([]); const [municipalityQuery,setMunicipalityQuery] = useState(''); const [addGeometryMode,setAddGeometryMode] = useState<'overlap'|'source'|'both'>('overlap'); const [showGkm,setShowGkm] = useState(true); const [showOtp,setShowOtp] = useState(true); const [showPoints,setShowPoints] = useState(true); const [showAdd,setShowAdd] = useState(true);
  useEffect(()=>{fetch(`${import.meta.env.BASE_URL}add-shortcuts-clusters.json`).then(r=>r.ok?r.json():null).then(d=>{if(d?.clusters)setClusters(d.clusters);}).catch(()=>{});},[]);
  useEffect(()=>{fetch(`${import.meta.env.BASE_URL}walk-divergence-candidates.geojson`).then(r=>{if(!r.ok)throw Error(`HTTP ${r.status}`);return r.json();}).then((d:FeatureCollection)=>{if(d.type!=='FeatureCollection'||!Array.isArray(d.features))throw Error('Ogiltig GeoJSON');setDivergenceData(d);}).catch(e=>setDivergenceError('Kandidatfilen kunde inte läsas: '+String(e)));},[]);
  useEffect(()=>{fetch(`${import.meta.env.BASE_URL}walk-divergence-segments.geojson`).then(r=>{if(!r.ok)throw Error(`HTTP ${r.status}`);return r.json();}).then((d:FeatureCollection)=>{if(d.type!=='FeatureCollection'||!Array.isArray(d.features))throw Error('Ogiltig GeoJSON');setDivergenceSegments(d);}).catch(e=>setDivergenceSegmentsError('Segmentfilen saknas eller kunde inte läsas: '+String(e)));},[]);
  useEffect(()=>{fetch(`${import.meta.env.BASE_URL}amhult-provisional-missing-osm.geojson`).then(r=>{if(!r.ok)throw Error(`HTTP ${r.status}`);return r.json();}).then((d:FeatureCollection)=>{if(d?.type!=='FeatureCollection'||!Array.isArray(d.features))throw Error('Ogiltig GeoJSON');setProvisionalGaps(d);setProvisionalGapsError('');}).catch(e=>setProvisionalGapsError('Förslagsfilen kunde inte läsas: '+String(e)));},[]);
  useEffect(()=>{fetch(`${import.meta.env.BASE_URL}review-data.json`).then(r=>{if(!r.ok)throw Error('Ingen granskningsdata hittades. Kör exportscriptet.');return r.json();}).then((d:Data)=>{setData(d);setSelected(d.cases.find(c=>c.case_id===initialWorkspace.selected)?.case_id??d.cases[0]?.case_id??'');}).catch(e=>setError(String(e)));},[]);
  useEffect(()=>{
    if(!mapNode.current)return;
    const popup = new Overlay({element:popupNode.current!,offset:[0,-18],positioning:'bottom-center',stopEvent:false});
    const baseLayer = new TileLayer({source:new OSM()});
    baseLayerRef.current = baseLayer;
    const osmNodeLayer=new VectorLayer({source:osmNodeSource.current,zIndex:106,visible:false,style:new Style({image:new CircleStyle({radius:4,fill:new Fill({color:'#fff'}),stroke:new Stroke({color:'#475569',width:1.5})})})});
    osmNodeLayerRef.current=osmNodeLayer;
    const map = new OLMap({target:mapNode.current,layers:[osmNodeLayer,
      baseLayer,
      new VectorLayer({source:gkmSource.current,style:feature=>new Style({stroke:new Stroke({color:clusterModeRef.current&&feature.get('case_id')!==selectedRef.current?'rgba(37,99,235,0.20)':'#2563eb',width:!clusterModeRef.current||feature.get('case_id')===selectedRef.current?6:2})})}),
      new VectorLayer({source:otpSource.current,style:feature=>new Style({stroke:new Stroke({color:clusterModeRef.current&&feature.get('case_id')!==selectedRef.current?'rgba(234,88,12,0.20)':'#ea580c',width:!clusterModeRef.current||feature.get('case_id')===selectedRef.current?5:2,lineDash:[8,5]})})}),
      new VectorLayer({source:addSource.current,style:feature=>new Style({stroke:new Stroke({color:feature.get('geometry_role')==='source'?mapColors.addSource:mapColors.addOverlap,width:feature.get('geometry_role')==='source'?3:7,lineDash:feature.get('geometry_role')==='source'?[7,5]:undefined})})}),
      new VectorLayer({source:osmCandidateSource.current,zIndex:105,style:feature=>{if(feature.get('hidden_by_review'))return undefined;const i=feature.get('candidate_index');const primary=i===activeOsmCandidateRef.current,secondary=i===mergeHighlightRef.current,preview=i===-1;const style=new Style({zIndex:preview?3:primary||secondary?2:1,stroke:new Stroke({color:preview?mapColors.mergePreview:primary?mapColors.selectedCorridor:secondary?mapColors.secondaryCorridor:mapColors.corridor,width:primary||secondary||preview?7:3,lineDash:preview?[8,4]:undefined})});return primary?[new Style({zIndex:2,stroke:new Stroke({color:mapColors.selectionOutline,width:11})}),style]:style;}}),
      new VectorLayer({source:osmDraftSource.current,zIndex:104,style:[new Style({stroke:new Stroke({color:'#ffffff',width:10})}),new Style({stroke:new Stroke({color:mapColors.draft,width:6,lineDash:[10,5]})})]}),
      new VectorLayer({source:stopSource.current,zIndex:110,style:feature=>{
        if(feature.get('gkm_endpoint'))return new Style({zIndex:0,image:new CircleStyle({radius:10,fill:new Fill({color:'rgba(255,255,255,0.65)'}),stroke:new Stroke({color:'#334155',width:3,lineDash:[4,3]})})});
        if(feature.get('area_stop_marker'))return new Style({image:new CircleStyle({radius:13,fill:new Fill({color:mapColors.areaStop}),stroke:new Stroke({color:'#fff',width:2})}),text:new Text({text:stopMarkerLabel(feature.get('designation'),feature.get('role'),true),font:'bold 12px sans-serif',fill:new Fill({color:'#fff'})})});
        const start=feature.get('role')==='start';
        const active=!clusterModeRef.current||feature.get('case_id')===selectedRef.current;
        return new Style({zIndex:1,image:new CircleStyle({radius:active?11:3,fill:new Fill({color:active?(start?'#15803d':'#b91c1c'):'rgba(100,116,139,0.35)'}),stroke:new Stroke({color:active?'#fff':'rgba(100,116,139,0.35)',width:active?2:1})}),
          text:active?new Text({text:stopMarkerLabel(feature.get('designation'),feature.get('role'),false),font:'bold 12px sans-serif',fill:new Fill({color:'#fff'})}):undefined});
      }}),
      new VectorLayer({source:divergenceSegmentSource.current,zIndex:99,style:feature=>new Style({stroke:new Stroke({color:feature.get('candidate_id')===highlightedDivergenceRef.current?'#e11d48':'#a855f7',width:feature.get('candidate_id')===highlightedDivergenceRef.current?10:6})})}),
      new VectorLayer({source:provisionalGapSource.current,zIndex:101,style:new Style({stroke:new Stroke({color:'#16a34a',width:9})})}),
      new VectorLayer({source:osmConnectionSource.current,zIndex:102,style:new Style({stroke:new Stroke({color:'#f59e0b',width:3,lineDash:[5,4]})})}),
      new VectorLayer({source:connectedProposalSource.current,zIndex:102,style:new Style({stroke:new Stroke({color:'#0891b2',width:5,lineDash:[6,3]})})}),
      new VectorLayer({source:osmAnchorSource.current,zIndex:107,style:feature=>new Style({image:new CircleStyle({radius:10,fill:new Fill({color:anchorColor(String(feature.get('osm_way_id')??''),feature.get('existing_node_id')==null?null:String(feature.get('existing_node_id')))}),stroke:new Stroke({color:'#fff',width:2})})})}),
      new VectorLayer({source:divergenceSource.current,zIndex:100,declutter:false,style:feature=>{
        const role=String(feature.get('point_role')??'');
        const selected=feature.get('candidate_id')===highlightedDivergenceRef.current;
        const center=role==='centroid';
        const radius=center?(selected?15:12):(selected?11:9);
        const color=center?'#6d28d9':role==='entry'?'#15803d':'#b91c1c';
        const label=center?'K':role==='entry'?'I':'U';
        return new Style({zIndex:selected?20:center?10:5,image:new CircleStyle({radius,fill:new Fill({color}),stroke:new Stroke({color:'#ffffff',width:selected?4:3})}),text:new Text({text:label,font:`bold ${center?13:11}px sans-serif`,fill:new Fill({color:'#ffffff'}),stroke:new Stroke({color:'rgba(0,0,0,0.45)',width:1})})});
      }})
    ],overlays:[popup],view:new View({center:[1300000,8100000],zoom:5}),controls:defaultControls()});
    map.on('singleclick',event=>{
      const corridor=map.forEachFeatureAtPixel(event.pixel,(feature,layer)=>layer?.getSource()===osmCandidateSource.current&&!feature.get('hidden_by_review')&&Number(feature.get('candidate_index'))>=0?Number(feature.get('candidate_index'))+1:undefined,{hitTolerance:6});
      if(corridor&&areaClickRef.current(corridor-1))return;
      const hits: {feature: any; kind: 'stop'|'gkm'|'otp'}[]=[];
      map.forEachFeatureAtPixel(event.pixel,(feature,layer)=>{if(layer?.getSource()===stopSource.current)hits.push({feature,kind:'stop'});else if(layer?.getSource()===gkmSource.current)hits.push({feature,kind:'gkm'});else if(layer?.getSource()===otpSource.current)hits.push({feature,kind:'otp'});},{hitTolerance:8});
      const feature=hits.find(h=>h.kind==='stop'&&!h.feature.get('gkm_endpoint'))?.feature??hits.find(h=>h.kind==='stop')?.feature??null;
      setInspected(hits[0]?.kind??null);
      if(feature?.get('gkm_endpoint')){setPointInfo({id:'',role:'Ändpunkt enligt GKM',gkmEndpoint:true});popup.setPosition(event.coordinate);}
      else if(feature){setPointInfo({id:String(feature.get('stop_point_id')),role:(feature.get('area_stop_marker')?'Hållplatsläge':feature.get('role')==='start'?'Startpunkt':'Slutpunkt')+' '+stopMarkerLabel(feature.get('designation'),feature.get('role'),Boolean(feature.get('area_stop_marker')))});popup.setPosition(event.coordinate);}
      else{setPointInfo(null);popup.setPosition(undefined);}
    });
    map.on('moveend',()=>{
      if(mapScopeRef.current===null)return;
      try{localStorage.setItem('gkm-map-position-v1',JSON.stringify({center:map.getView().getCenter(),zoom:map.getView().getZoom()}));}catch(error){console.error('Kunde inte spara kartposition',error);}
    });
    mapRef.current=map;
    const testTarget=mapNode.current;
    if(import.meta.env.DEV&&import.meta.env.MODE==='e2e'&&testTarget){
      Object.defineProperty(testTarget,'__e2ePixel',{value:(coordinate:number[])=>map.getPixelFromCoordinate(coordinate),configurable:true});
      Object.defineProperty(testTarget,'__e2eDraft',{value:()=>{const geometry=osmDraftSource.current.getFeatures()[0]?.getGeometry();return geometry instanceof LineString?geometry.getCoordinates():[];},configurable:true});
      Object.defineProperty(testTarget,'__e2eAnchors',{value:()=>osmAnchorSource.current.getFeatures().map(f=>({endpoint:Number(f.get('endpoint_index')),coordinate:[...f.getGeometry()!.getCoordinates()]})),configurable:true});
    }
    return ()=>{if(import.meta.env.DEV&&import.meta.env.MODE==='e2e'&&testTarget){Reflect.deleteProperty(testTarget,'__e2ePixel');Reflect.deleteProperty(testTarget,'__e2eAnchors');Reflect.deleteProperty(testTarget,'__e2eDraft');}map.setTarget(undefined);mapRef.current=null;};
  },[]);
  useEffect(()=>{
    setBulkDismissed([]);
    areaAnalysisGuard.current.invalidate();
    setOsmAnalysisBusy(false);
    osmDraftSource.current.clear();
    osmCandidateSource.current.clear();
    setOsmCandidates([]);
    setActiveOsmCandidate(null);
    setDraftAreaCorridor(null);
    draftAreaCorridorRef.current=null;
    sharedSession?.pinArea(null);areaStorageRef.current=null;areaDraftsRef.current={};setMergedAway({});mergeHistoryRef.current=[];rejectedAreaAnchorsRef.current={};
    connectedDraftCandidateRef.current=null;
    setAreaRestoreError('');
    setOsmAnalysisSummary('');
    setOsmDraftCount(0);
    setOsmEditMode('idle');
    setOsmStatus('');
  },[sidebarPerspective==='areas'?'area:'+stopAreaSelected:'route:'+selected]);
  useEffect(()=>{
    const map=mapRef.current;
    if(!map)return;
    osmDrawRef.current&&map.removeInteraction(osmDrawRef.current);
    osmModifyRef.current&&map.removeInteraction(osmModifyRef.current);
    osmSnapRef.current&&map.removeInteraction(osmSnapRef.current);
    osmDrawRef.current=null;osmModifyRef.current=null;osmSnapRef.current=null;
    if(osmEditMode==='draw'){
      const interaction=new Draw({source:osmDraftSource.current,type:'LineString'});
      interaction.on('drawstart',()=>{connectedDraftCandidateRef.current=null;osmDraftSource.current.clear();setOsmDraftCount(0);});
      interaction.on('drawend',()=>{setOsmDraftCount(1);setOsmStatus('Utkast skapat. Kontrollera och justera geometrin före export.');setOsmEditMode('idle');});
      map.addInteraction(interaction);osmDrawRef.current=interaction;
    }else if(osmEditMode==='modify'){
      const interaction=new Modify({source:osmDraftSource.current});
      interaction.on('modifyend',()=>{
        const line=osmDraftSource.current.getFeatures()[0]?.getGeometry();
        let invalidated=0;
        if((draftAreaCorridorRef.current!==null||connectedDraftCandidateRef.current)&&line instanceof LineString){
          const coords=line.getCoordinates();
          for(const anchor of osmAnchorSource.current.getFeatures()){
            const position=anchor.getGeometry()?.getCoordinates();
            if(!position)continue;
            const index=Number(anchor.get('endpoint_index'));
            const target=index===0?coords[0]:index===1?coords[coords.length-1]:line.getClosestPoint(position);
            if(Math.hypot(target[0]-position[0],target[1]-position[1])>0.000001){
              if(anchor.get('osm_way_id'))invalidated++;
              anchor.set('osm_way_id','');
              anchor.set('existing_node_id',null);
              anchor.set('suggested_way_id','');
              anchor.getGeometry()?.setCoordinates(target);
            }
          }
          setAnchorRevision(n=>n+1);
        }
        setOsmStatus(invalidated?invalidated+' OSM-anslutningar behöver granskas igen efter geometriredigering.':'Geometrin är justerad. Kontrollera anslutningarna före export.');
      });
      map.addInteraction(interaction);osmModifyRef.current=interaction;
    }
    if(osmEditMode!=='idle'){
      const snapping=new Snap({source:osmDraftSource.current});
      map.addInteraction(snapping);osmSnapRef.current=snapping;
    }
    return ()=>{
      if(osmDrawRef.current===undefined)return;
      if(osmDrawRef.current)map.removeInteraction(osmDrawRef.current);
      if(osmModifyRef.current)map.removeInteraction(osmModifyRef.current);
      if(osmSnapRef.current)map.removeInteraction(osmSnapRef.current);
      osmDrawRef.current=null;osmModifyRef.current=null;osmSnapRef.current=null;
    };
  },[osmEditMode]);
  const routeFiles=routeOsmFiles(data?.cases.find(c=>c.case_id===selected)?.stop_areas);
  const routeFilesKey=routeFiles.join('|');
  useEffect(()=>{
    let cancelled=false;
    osmWalkwaySource.current.clear();osmCrossingSource.current.clear();osmNodeSource.current.clear();
    const areaFile=areaOsmFile(stopAreaSelected);
    const files=sidebarPerspective==='areas'?(areaFile?[areaFile]:[]):routeFiles;
    if(!files.length){setOsmWalkwayStatus('OSM-underlag saknas för snappning i detta ärende.');return;}
    setOsmWalkwayStatus('Läser lokala OSM-gångvägar för snappning...');
    loadOsmFiles(files).then(data=>{
      if(cancelled)return;
      let count=0;
      for(const entry of data.features??[]){
        const geometry=entry.geometry,properties=entry.properties??{};
        if(geometry?.type!=='LineString'||!Array.isArray(geometry.coordinates)||geometry.coordinates.length<2)continue;

        const line=new Feature(new LineString(geometry.coordinates.map(p=>fromLonLat(p))));
        line.set('osm_way_id',String(properties.osm_id??''));
        line.set('osm_node_ids',properties.osm_node_ids);
        line.set('osm_review_tags',properties);
        line.set('osm_highway',properties.highway);
        line.set('osm_access',properties.access);
        line.set('osm_foot',properties.foot);
        line.set('osm_layer',properties.layer);
        line.set('osm_bridge',properties.bridge);
        line.set('osm_tunnel',properties.tunnel);
        osmCrossingSource.current.addFeature(line);
        if(properties.access==='private'||properties.access==='no'||properties.foot==='no'||properties.foot==='private')continue;
        osmWalkwaySource.current.addFeature(line.clone());
        count++;
      }
      const markers=osmNodeMarkers(osmWalkwaySource.current.getFeatures().map(f=>({wayId:String(f.get('osm_way_id')),coordinates:f.getGeometry()!.getCoordinates(),nodeIds:f.get('osm_node_ids')})));
      osmNodeSource.current.addFeatures(markers.map(m=>new Feature({geometry:new Point(m.coordinates),osm_node_id:m.id,osm_way_ids:m.wayIds})));
      setOsmWalkwayStatus(count?count+' OSM-gångvägar tillgängliga för snappning.':'Inga tillåtna OSM-gångvägar hittades.');
    }).catch(error=>{if(!cancelled)setOsmWalkwayStatus('OSM-snappning otillgänglig: '+String(error));});
    return()=>{cancelled=true;osmWalkwaySource.current.clear();osmCrossingSource.current.clear();osmNodeSource.current.clear();};
  },[selected,highlightedDivergence,provisionalGaps,sidebarPerspective,stopAreaSelected,data,routeFilesKey]);
  useEffect(()=>{osmNodeLayerRef.current?.setVisible(showOsmNodes||editingOsmAnchors);},[showOsmNodes,editingOsmAnchors]);
  const analyzeSelectedOsm=async()=>{
    const file=routeFiles;
    if(!file.length){setOsmAnalysisSummary('Lokalt OSM-underlag saknas för detta ärende.');return;}
    const gkm=gkmSource.current.getFeatures().filter(f=>String(f.get('case_id'))===selected).flatMap(f=>{
      const geom=f.getGeometry();return geom instanceof LineString?[geom]:geom instanceof MultiLineString?geom.getLineStrings():[];
    });
    setOsmAnalysisBusy(true);setOsmAnalysisSummary('Analyserar GKM mot OSM...');
    try{
      const result=await findOsmCandidates(gkm,file);
      osmCandidateSource.current.clear();
      result.candidates.forEach((candidate,index)=>{const feature=new Feature(candidate.line.clone());feature.set('candidate_index',index);osmCandidateSource.current.addFeature(feature);});
      setOsmCandidates(result.candidates);setActiveOsmCandidate(null);setOsmAnalysisSummary(result.summary);
    }catch(e){osmCandidateSource.current.clear();setOsmCandidates([]);setOsmAnalysisSummary('Jämförelsen misslyckades: '+String(e));}
    finally{setOsmAnalysisBusy(false);}
  };
  const analyzeStopAreaOsm=async()=>{
    if(!data||!stopAreaSelected)return;
    const areaCases=data.cases.filter(c=>c.stop_areas?.some(a=>a.gid===stopAreaSelected));
    const areaIds=new Set(areaCases.map(c=>c.case_id));
    const areaName=areaCases.flatMap(c=>c.stop_areas??[]).find(a=>a.gid===stopAreaSelected)?.name??'';
    const file=areaOsmFile(stopAreaSelected);
    if(!file){
      setOsmAnalysisSummary('OSM-underlag saknas för valt hållplatsområde.');
      return;
    }
    const format=new GeoJSON();
    const routes=format.readFeatures(data.gkm,{dataProjection:'EPSG:4326',featureProjection:'EPSG:3857'})
      .filter(f=>areaIds.has(String(f.get('case_id'))))
      .flatMap(f=>{const geom=f.getGeometry();const caseId=String(f.get('case_id'));return (geom instanceof LineString?[geom]:geom instanceof MultiLineString?geom.getLineStrings():[]).map(line=>({caseId,line}));});
    const lines=routes.map(r=>r.line);
    const network=buildAreaNetwork(routes);
    const request=areaAnalysisGuard.current.begin();
    setOsmAnalysisBusy(true);setOsmAnalysisSummary('Analyserar '+areaCases.length+' förbindelser gemensamt mot OSM...');
    try{
      const result=await findOsmCandidates(network.edges.map(edge=>edge.line),file);
      if(!areaAnalysisGuard.current.isCurrent(request))return;
      // Split raw candidate paths into short pieces. Match each piece by its
      // midpoint and unoriented direction, not by entire candidate endpoints.
      // Retain the original GKM coordinates for every retained piece.
      const seen=new Map<string,number>();
      const candidates:OsmCandidate[]=[];
      let duplicatePieces=0;
      for(const candidate of result.candidates){
        const line=candidate.line;
        const length=line.getLength();
        const pieces=Math.max(1,Math.ceil(length/2));
        let run:number[][]=[];
        const flush=()=>{
          if(run.length<2){run=[];return;}
          const segment=new LineString(run);
          if(segment.getLength()>0)candidates.push({...candidate,line:segment,length:segment.getLength()});
          run=[];
        };
        for(let i=0;i<pieces;i++){
          const start=line.getCoordinateAt(i/pieces);
          const end=line.getCoordinateAt((i+1)/pieces);
          const mid=[(start[0]+end[0])/2,(start[1]+end[1])/2];
          const angle=Math.atan2(end[1]-start[1],end[0]-start[0]);
          const orientation=((angle%Math.PI)+Math.PI)%Math.PI;
          const key=[Math.round(mid[0]/2),Math.round(mid[1]/2),Math.round(orientation/(Math.PI/12))].join(':');
          if(seen.has(key)){duplicatePieces++;flush();continue;}
          seen.set(key,1);
          if(!run.length)run.push(start);
          run.push(end);
        }
        flush();
      }
      const mergedCandidates=buildCandidateCorridors(candidates);
      osmCandidateSource.current.clear();
      mergedCandidates.forEach((candidate,index)=>{const feature=new Feature(candidate.line.clone());feature.set('candidate_index',index);osmCandidateSource.current.addFeature(feature);});
      setBulkDismissed([]);setAreaCorridorDecisions({});setShowRejectedCorridors(false);setDraftAreaCorridor(null);draftAreaCorridorRef.current=null;sharedSession?.pinArea(null);areaStorageRef.current=null;areaDraftsRef.current={};setMergedAway({});mergeHistoryRef.current=[];rejectedAreaAnchorsRef.current={};
      const signature=JSON.stringify(mergedCandidates.map(c=>c.line.getCoordinates()));
      areaStorageRef.current={area:stopAreaSelected,signature};
       sharedSession?.pinArea(stopAreaSelected);
      setOsmQueue(q=>invalidateAreaApprovals(q,stopAreaSelected,i=>i.signature!==signature));
      try{
        const saved=sharedSession?readSharedAreaReview(sharedSession,stopAreaSelected,signature):readAreaReview(reviewStorage,stopAreaSelected,signature);
        if(saved){
          areaDraftsRef.current=saved.drafts;
          rejectedAreaAnchorsRef.current=saved.rejected;
          mergeHistoryRef.current=saved.history;
          setMergedAway(saved.hidden);
          setAreaCorridorDecisions(saved.decisions);
        }
        setAreaRestoreError('');
      }catch(error){setAreaRestoreError('Kunde inte läsa sparad områdesgranskning: '+String(error));sharedSession?.pinArea(null);areaStorageRef.current=null;}
      setOsmCandidates(mergedCandidates);setActiveOsmCandidate(!restoredAnalysisRef.current&&Number.isInteger(initialWorkspace.corridor)&&mergedCandidates[initialWorkspace.corridor]?initialWorkspace.corridor:null);restoredAnalysisRef.current=true;
      setOsmAnalysisSummary((areaName||stopAreaSelected)+': '+areaCases.length+' förbindelser i området. Analysen körd på '+network.edges.length+' unika GKM-kanter. GKM-nät: '+network.edges.length+' unika originalkanter av '+network.inputEdges+' förekomster, '+network.sharedEdges+' kanter delas av flera förbindelser. '+result.candidates.length+' råkandidater, '+duplicatePieces+' överlappande delbitar bortsorterade, '+candidates.length+' fragment efter första filtreringen, '+mergedCandidates.length+' representativa turkosa korridorlinjer efter geometrisk gruppering. Detta är en preliminär geometrisk gruppering, inte verifierade unika OSM-ändringsförslag. Korsningar, närliggande parallella vägar och nätverkstopologi behöver fortfarande granskas.');
    }catch(e){if(areaAnalysisGuard.current.isCurrent(request)){osmCandidateSource.current.clear();setOsmCandidates([]);setOsmAnalysisSummary('Områdesanalysen misslyckades: '+String(e));}}
    finally{if(areaAnalysisGuard.current.isCurrent(request))setOsmAnalysisBusy(false);}
  };
  useEffect(()=>{
    let cancelled=false;
    divergenceSource.current.clear();
    divergenceSegmentSource.current.clear();
    provisionalGapSource.current.clear();
    osmConnectionSource.current.clear();
    setSelectedDivergences([]);
    if(!connectedDraftCandidateRef.current)setHighlightedDivergence(null);
    const c=data?.cases.find(item=>item.case_id===selected);
    if(!c||!divergenceData||!showDivergences)return;
    const run=async()=>{
      const ids=[String(c.start_gid).trim(),String(c.end_gid).trim()].sort();
      const bytes=new TextEncoder().encode(ids.join('|'));
      const hash=await crypto.subtle.digest('SHA-1',bytes);
      const pairId=Array.from(new Uint8Array(hash)).map(b=>b.toString(16).padStart(2,'0')).join('').slice(0,20);
      if(cancelled)return;
      const matching=divergenceData.features.filter(f=>{
        const props=f.properties;
        return Array.isArray(props?.affected_pair_ids)&&props.affected_pair_ids.includes(pairId);
      });
      const format=new GeoJSON();
      divergenceSource.current.addFeatures(format.readFeatures({type:'FeatureCollection',features:matching},{dataProjection:'EPSG:4326',featureProjection:'EPSG:3857'}));
      if(divergenceSegments){
        const candidateIds=new Set(matching.map(f=>String(f.properties?.candidate_id??'')));
        const segments=divergenceSegments.features.filter(f=>candidateIds.has(String(f.properties?.candidate_id??'')));
        divergenceSegmentSource.current.addFeatures(format.readFeatures({type:'FeatureCollection',features:segments},{dataProjection:'EPSG:4326',featureProjection:'EPSG:3857'}));
      }
      if(provisionalGaps){const candidateIds=new Set(matching.map(f=>String(f.properties?.candidate_id??'')));const gaps=provisionalGaps.features.filter(f=>candidateIds.has(String(f.properties?.candidate_id??'')));provisionalGapSource.current.addFeatures(format.readFeatures({type:'FeatureCollection',features:gaps},{dataProjection:'EPSG:4326',featureProjection:'EPSG:3857'}));}
       const unique=new globalThis.Map<string,{id:string;affectedPairs:number;segmentInstances:number;medianLength:number|null;maxDistance:number|null}>();
      for(const f of matching){const p=f.properties??{};const id=String(p.candidate_id??'');if(!id||unique.has(id))continue;unique.set(id,{id,affectedPairs:Number(p.affected_unordered_pairs??0),segmentInstances:Number(p.segment_instances??0),medianLength:typeof p.median_segment_length_m==='number'?p.median_segment_length_m:null,maxDistance:typeof p.max_gkm_to_otp_distance_m==='number'?p.max_gkm_to_otp_distance_m:null});}
      setSelectedDivergences([...unique.values()]);
    };
    run().catch(e=>{if(!cancelled)setDivergenceError('Kopplingen misslyckades: '+String(e));});
    return()=>{cancelled=true;};
  },[data,selected,divergenceData,divergenceSegments,provisionalGaps,showDivergences]);
  function suggestedRouteAnchors(id:string){
    const gap=provisionalGaps?.features.find(f=>f.properties?.candidate_id===id);
    const checks=gap?.properties?.endpoint_checks;
    const points:Feature<Point>[]=[];
    if(!Array.isArray(checks))return points;
    const coords=(gap?.geometry as {coordinates?:number[][]}|undefined)?.coordinates;
    checks.slice(0,2).forEach((check,index)=>{
      if(!check||typeof check!=='object')return;
      const nearest=check.nearest_way_point;
      const position=Array.isArray(nearest)&&nearest.length>=2&&nearest.every(Number.isFinite)
        ?nearest:coords?.[index===0?0:coords.length-1];
      if(!position||position.length<2)return;
      const anchor=new Feature(new Point(fromLonLat(position)));
      anchor.set('endpoint_index',index);
      anchor.set('osm_way_id',String(check.nearest_walkable_osm_way_id??''));
      anchor.set('existing_node_id',null);
      points.push(anchor);
    });
    return points;
  }
  useEffect(()=>{
    if(sidebarPerspective==='areas'&&stopAreaSelected)return;
    osmAnchorSource.current.clear();
    if(!highlightedDivergence){setEditingOsmAnchors(false);return;}
    // Previewing a different candidate must not replace the draft's selected nodes.
    const points=connectedDraftCandidateRef.current===highlightedDivergence
      ?routeDraftAnchors.current:suggestedRouteAnchors(highlightedDivergence);
    osmAnchorSource.current.addFeatures(points);
    setAnchorRevision(n=>n+1);
  },[provisionalGaps,highlightedDivergence,sidebarPerspective,stopAreaSelected]);
  useEffect(()=>{
    const map=mapRef.current;
    if(!map||!editingOsmAnchors||!osmWalkwayStatus.includes('tillgängliga för snappning'))return;
    const original=new Map<Feature<Point>,number[]>();
    const interaction=new Modify({source:osmAnchorSource.current});
    interaction.on('modifystart',event=>{
      original.clear();
      event.features.forEach(feature=>{
        const point=feature as Feature<Point>;
        const position=point.getGeometry()?.getCoordinates();
        if(position)original.set(point,[...position]);
      });
    });
    interaction.on('modifyend',event=>{
      let accepted=0,rejected=0;
      event.features.forEach(feature=>{
        const point=feature as Feature<Point>;
        const position=point.getGeometry()?.getCoordinates();
        if(!position)return;
        let nearest:{coordinates:number[];distance:number;way:string;node:string|null}|null=null;
        for(const way of osmWalkwaySource.current.getFeatures()){
          const line=way.getGeometry();
          if(!line)continue;
          const coordinates=line.getClosestPoint(position);
          const distance=Math.hypot(coordinates[0]-position[0],coordinates[1]-position[1]);
          if(nearest&&distance>=nearest.distance)continue;
          const vertices=line.getCoordinates();
          const ids=way.get('osm_node_ids') as unknown;
          let node:string|null=null;
          if(Array.isArray(ids)&&ids.length===vertices.length){
            const index=vertices.findIndex(vertex=>Math.hypot(vertex[0]-coordinates[0],vertex[1]-coordinates[1])<0.15);
            if(index>=0&&typeof ids[index]==='number')node=String(ids[index]);
          }
          nearest={coordinates,distance,way:String(way.get('osm_way_id')??''),node};
        }
        const preferredNode=nearestOsmNode(position,osmNodeSource.current.getFeatures().map(f=>({id:String(f.get('osm_node_id')),coordinates:f.getGeometry()!.getCoordinates(),wayIds:f.get('osm_way_ids') as string[]})),map.getView().getResolution()??0);
        if(preferredNode){
          const previousWay=String(point.get('osm_way_id')??'');
          const way=preferredNode.wayIds.includes(previousWay)?previousWay:nearest&&preferredNode.wayIds.includes(nearest.way)?nearest.way:preferredNode.wayIds[0];
          nearest={coordinates:preferredNode.coordinates,distance:Math.hypot(preferredNode.coordinates[0]-position[0],preferredNode.coordinates[1]-position[1]),way,node:preferredNode.id};
        }
        if(nearest&&nearest.distance<=12){
          point.getGeometry()?.setCoordinates(nearest.coordinates);
          point.set('osm_way_id',nearest.way);
          point.set('existing_node_id',nearest.node);
          // Only move the selected endpoint. Keep manually edited intermediate vertices.
          if((sidebarPerspective==='areas'&&stopAreaSelected)||
             (connectedDraftCandidateRef.current&&connectedDraftCandidateRef.current===highlightedDivergence)){
            const draft=osmDraftSource.current.getFeatures()[0]?.getGeometry();
            const endpointIndex=point.get('endpoint_index');
            if(draft instanceof LineString&&(endpointIndex===0||endpointIndex===1)){
              const coordinates=draft.getCoordinates();
              coordinates[endpointIndex===0?0:coordinates.length-1]=[...nearest.coordinates];
              draft.setCoordinates(coordinates);
            }else if(draft instanceof LineString&&Number(endpointIndex)>1){
              const coordinates=draft.getCoordinates();
              const old=original.get(point)??position;
              let best=Infinity,segment=1,fraction=0;
              for(let i=1;i<coordinates.length;i++){
                const a=coordinates[i-1],b=coordinates[i],dx=b[0]-a[0],dy=b[1]-a[1];
                const len=dx*dx+dy*dy;
                if(!len)continue;
                const t=Math.max(0,Math.min(1,((old[0]-a[0])*dx+(old[1]-a[1])*dy)/len));
                const dist=Math.hypot(old[0]-a[0]-t*dx,old[1]-a[1]-t*dy);
                if(dist<best){best=dist;segment=i;fraction=t;}
              }
              if(fraction<0.000001&&segment>1)coordinates[segment-1]=[...nearest.coordinates];
              else if(fraction>0.999999&&segment<coordinates.length-1)coordinates[segment]=[...nearest.coordinates];
              else coordinates.splice(segment,0,[...nearest.coordinates]);
              draft.setCoordinates(coordinates);
            }
          }
          accepted++;
        }else{
          const previous=original.get(point);
          if(previous)point.getGeometry()?.setCoordinates(previous);
          rejected++;
        }
      });
      setAnchorRevision(n=>n+1);
      setOsmStatus(rejected?'Punkt utanför tillåten OSM-gångväg återställd. '+accepted+' anslutningar uppdaterade.':accepted+' anslutning(ar) snappade till OSM-gångväg.');
    });
    const removeInternalAnchor=(event:import('ol/MapBrowserEvent').default)=>{
      if(sidebarPerspective!=='areas')return;
      const index=draftAreaCorridorRef.current;
      if(index===null)return;
      const anchor=osmAnchorSource.current.getFeatures().find(f=>Number(f.get('endpoint_index'))>1&&Math.hypot(...(()=>{const p=map.getPixelFromCoordinate(f.getGeometry()!.getCoordinates());return [p[0]-event.pixel[0],p[1]-event.pixel[1]];})())<=12);
      if(!anchor)return;
      if(!event.originalEvent.altKey){
        const position=anchor.getGeometry()!.getCoordinates();
        const suggested=String(anchor.get('suggested_way_id')??'');
        const way=osmCrossingSource.current.getFeatures().find(f=>String(f.get('osm_way_id'))===suggested&&getDistance(toLonLat(f.getGeometry()!.getClosestPoint(position)),toLonLat(position))<0.15);
        if(!way)return;
        if(!osmWalkwaySource.current.getFeatures().some(f=>String(f.get('osm_way_id'))===suggested)&&!window.confirm('Bekräfta att gångpassage över denna väg är möjlig och säker. Vägens åtkomsttaggar ändras inte.'))return;
        const vertices=way.getGeometry()!.getCoordinates();
        const ids=way.get('osm_node_ids');
        const vertex=vertices.findIndex(p=>Math.hypot(p[0]-position[0],p[1]-position[1])<0.000001);
        anchor.set('osm_way_id',suggested);
        anchor.set('existing_node_id',vertex>=0&&Array.isArray(ids)&&ids[vertex]!=null?String(ids[vertex]):null);
        setAnchorRevision(n=>n+1);
        setOsmStatus('Intern anslutning bekräftad för OSM-way '+suggested+'.');
        return;
      }
      (rejectedAreaAnchorsRef.current[index]??=[]).push([...anchor.getGeometry()!.getCoordinates()]);
      osmAnchorSource.current.removeFeature(anchor);
      setAnchorRevision(n=>n+1);
      setOsmStatus('Intern anslutningspunkt avfärdad.');
    };
    map.on('singleclick',removeInternalAnchor);
    map.addInteraction(interaction);osmAnchorModifyRef.current=interaction;
    // Snap is added after Modify so it receives pointer events first in OpenLayers.
    const snapping=new Snap({source:osmWalkwaySource.current,pixelTolerance:12});
    map.addInteraction(snapping);osmAnchorSnapRef.current=snapping;
    return()=>{
      map.un('singleclick',removeInternalAnchor);
      map.removeInteraction(snapping);map.removeInteraction(interaction);
      if(osmAnchorModifyRef.current===interaction)osmAnchorModifyRef.current=null;
      if(osmAnchorSnapRef.current===snapping)osmAnchorSnapRef.current=null;
    };
  },[editingOsmAnchors,osmWalkwayStatus,sidebarPerspective,stopAreaSelected,highlightedDivergence]);
  // The green GKM segment remains untouched. The connected proposal is a separate geometry.
  const connectedProposal = useMemo(()=>{
    if(!provisionalGaps||!highlightedDivergence)return null;
    const gap=provisionalGaps.features.find(f=>f.properties?.candidate_id===highlightedDivergence);
    const geometry=gap?.geometry as {type?:string;coordinates?:number[][]}|undefined;
    if(geometry?.type!=='LineString'||!geometry.coordinates?.length)return null;
    const coordinates=geometry.coordinates.map(point=>fromLonLat(point));
    const anchors=osmAnchorSource.current.getFeatures();
    const start=anchors.find(f=>f.get('endpoint_index')===0)?.getGeometry()?.getCoordinates();
    const finish=anchors.find(f=>f.get('endpoint_index')===1)?.getGeometry()?.getCoordinates();
    if(start)coordinates.unshift([...start]);
    if(finish)coordinates.push([...finish]);
    return new LineString(coordinates);
  },[provisionalGaps,highlightedDivergence,anchorRevision]);
  useEffect(()=>{
    connectedProposalSource.current.clear();
    osmConnectionSource.current.clear();
    if(!connectedProposal)return;
    if(showOsmConnections&&connectedDraftCandidateRef.current!==highlightedDivergence)connectedProposalSource.current.addFeature(new Feature(connectedProposal.clone()));
  },[connectedProposal,highlightedDivergence,showOsmConnections]);
  useEffect(()=>{
    const source=osmAnchorSource.current;
    const onChange=()=>setAnchorRevision(n=>n+1);
    source.on('changefeature',onChange);
    return()=>{source.un('changefeature',onChange);};
  },[]);
  useEffect(()=>{osmCandidateSource.current.changed();},[activeOsmCandidate]);
  useEffect(()=>{
    osmCandidateSource.current.getFeatures().forEach(feature=>{
      const index=Number(feature.get('candidate_index'));
      feature.set('hidden_by_review',mergedAway[index]!==undefined||(areaCorridorDecisions[index]==='reject'&&!showRejectedCorridors));
    });
  },[areaCorridorDecisions,showRejectedCorridors,osmCandidates,mergedAway]);
  const updateAreaCorridorDecision=(index:number,decision:'keep'|'reject'|null)=>{
    setBulkDismissed(previous=>previous.filter(i=>i!==index));
    if(decision==='reject')setOsmQueue(q=>invalidateAreaApprovals(q,stopAreaSelected,i=>i.corridor===index));
    setAreaCorridorDecisions(previous=>{
      const next={...previous};
      if(decision===null)delete next[index];else next[index]=decision;
      return next;
    });
  };
  const bulkIndices=osmCandidates.map((_,i)=>i).filter(i=>mergedAway[i]===undefined);
  const bulkPending=bulkIndices.filter(i=>!areaCorridorDecisions[i]);
  const dismissRemaining=()=>{
    if(!bulkIndices.some(i=>areaCorridorDecisions[i]==='keep')||!bulkPending.length)return;
    const affected=new Set(bulkPending);
    setAreaCorridorDecisions(dismissOtherCorridors(bulkIndices,areaCorridorDecisions));
    setBulkDismissed(bulkPending);
    setOsmQueue(q=>invalidateAreaApprovals(q,stopAreaSelected,i=>affected.has(i.corridor)));
    if(activeOsmCandidate!==null&&affected.has(activeOsmCandidate))setActiveOsmCandidate(null);
  };
  const undoBulkDismiss=()=>{
    setAreaCorridorDecisions(previous=>{
      const next={...previous};
      for(const i of bulkDismissed)if(next[i]==='reject')delete next[i];
      return next;
    });
    setBulkDismissed([]);
  };
  useEffect(()=>{divergenceSource.current.changed();divergenceSegmentSource.current.changed();},[highlightedDivergence]);
  const useCandidateAsDraft=(candidate:OsmCandidate,index:number)=>{
    const previousIndex=draftAreaCorridorRef.current;
    if(previousIndex!==null){
      const previousLine=osmDraftSource.current.getFeatures()[0]?.getGeometry();
      if(previousLine instanceof LineString){
        areaDraftsRef.current[previousIndex]={
          ...corridorTags(areaDraftsRef.current[previousIndex]),
          coordinates:previousLine.getCoordinates().map(point=>[...point]),
          anchors:osmAnchorSource.current.getFeatures().map(anchor=>({
            coordinates:[...(anchor.getGeometry()?.getCoordinates()??[])],
            endpoint:Number(anchor.get('endpoint_index')),
            wayId:String(anchor.get('osm_way_id')??''),
            nodeId:anchor.get('existing_node_id')==null?null:String(anchor.get('existing_node_id')),suggestedWayId:String(anchor.get('suggested_way_id')??'')
          }))
        };
      }
    }
    connectedDraftCandidateRef.current=null;
    setEditingOsmAnchors(false);
    osmAnchorSource.current.clear();
    setActiveOsmCandidate(index);
    setDraftAreaCorridor(index);
    draftAreaCorridorRef.current=index;
    const saved=areaDraftsRef.current[index];
    osmDraftSource.current.clear();
    const original=candidate.line.getCoordinates();
    // Simplify in a local metric projection approximation, preserving endpoints.
    const latitude=toLonLat(original[Math.floor(original.length/2)])[1];
    const tolerance=0.5/Math.max(0.01,Math.cos(latitude*Math.PI/180));
    const simplified=new LineString(original).simplify(tolerance);
    osmDraftSource.current.addFeature(new Feature<LineString>(saved?new LineString(saved.coordinates):simplified instanceof LineString?simplified:new LineString(original)));
    const coords=osmDraftSource.current.getFeatures()[0].getGeometry()!.getCoordinates();
    const anchors=saved?.anchors.length?saved.anchors:[
      {coordinates:[...coords[0]],endpoint:0,wayId:'',nodeId:null},
      {coordinates:[...coords[coords.length-1]],endpoint:1,wayId:'',nodeId:null}
    ];
    anchors.forEach(item=>{
      const anchor=new Feature(new Point([...item.coordinates]));
      anchor.set('area_anchor',true);
      anchor.set('endpoint_index',item.endpoint);
      anchor.set('osm_way_id',item.wayId);
      anchor.set('existing_node_id',item.nodeId);
      anchor.set('suggested_way_id','suggestedWayId' in item?item.suggestedWayId??'':'');
      osmAnchorSource.current.addFeature(anchor);
    });
    setAnchorRevision(n=>n+1);
    setOsmDraftCount(1);setOsmEditMode('idle');
    setOsmStatus(saved?'Sparat utkast och anslutningspunkter för korridor '+(index+1)+' återställda.':'Utkast och orange anslutningspunkter skapade för korridor '+(index+1)+'. Anslutningarna måste verifieras.');
  };
  const [mergeCorridor,setMergeCorridor]=useState<number|null>(null);
  const [areaAction,setAreaAction]=useState<'review'|'merge'|'edit'|'anchors'>('review');
  const areaClickRef=useRef<(index:number)=>boolean>(()=>false);
  const mergeHighlightRef=useRef<number|null>(null);
  mergeHighlightRef.current=areaAction==='merge'?mergeCorridor:null;
  areaClickRef.current=(index)=>{if(sidebarPerspective!=='areas'||osmEditMode!=='idle'||editingOsmAnchors||index<0||!osmCandidates[index])return false;if(areaAction==='merge'&&activeOsmCandidate!==null){if(index!==activeOsmCandidate){setMergeCorridor(index);setMergedCorridor(null);setOsmStatus('');}}else{setActiveOsmCandidate(index);setAreaAction('review');setOsmStatus('');}setTab('osm');return true;};
  useEffect(()=>{osmCandidateSource.current.changed();},[mergeCorridor,areaAction]);
  const [mergedCorridor,setMergedCorridor]=useState<{first:number;second:number;coordinates:number[][]}|null>(null);
  useEffect(()=>{setMergeCorridor(null);setMergedCorridor(null);setAreaAction('review');},[osmCandidates,stopAreaSelected]);
  const previewCorridorMerge=()=>{
    if(activeOsmCandidate===null||mergeCorridor===null||activeOsmCandidate===mergeCorridor)return;
    const first=activeOsmCandidate,second=mergeCorridor;
    const coords=(index:number)=>{
      const live=draftAreaCorridorRef.current===index?osmDraftSource.current.getFeatures()[0]?.getGeometry():null;
      return (live?.getCoordinates()??areaDraftsRef.current[index]?.coordinates??osmCandidates[index].line.getCoordinates()).map(p=>[...p]);
    };
    const a=coords(first),b=coords(second);
    const {gap,coordinates}=previewMerge(a,b);
    if(!coordinates){setMergedCorridor(null);setOsmStatus('Avstånd mellan närmaste ändpunkter: '+gap.toFixed(1)+' m. Justera geometrin till högst 5 m avstånd.');return;}
    setMergedCorridor({first,second,coordinates});
    setOsmStatus('Förhandsvisning av sammanfogade korridorer '+(first+1)+' och '+(second+1)+'. Tillkommande anslutningssträcka: '+gap.toFixed(2)+' m. Originalutkasten är oförändrade.');
  };
  useEffect(()=>{
    if(!mergedCorridor)return;
    const feature=new Feature(new LineString(mergedCorridor.coordinates));
    feature.set('candidate_index',-1);
    osmCandidateSource.current.addFeature(feature);
    return()=>{osmCandidateSource.current.removeFeature(feature);};
  },[mergedCorridor]);
  const mergeHistoryRef=useRef<MergeSnapshot[]>([]);
  const undoCorridorMerge=()=>{
    const snapshot=undoMerge(mergeHistoryRef.current);
    if(!snapshot)return;
    setOsmQueue(q=>invalidateAreaApprovals(q,stopAreaSelected,()=>true));
    draftAreaCorridorRef.current=null;
    areaDraftsRef.current=snapshot.drafts;
    rejectedAreaAnchorsRef.current=snapshot.rejected;
    setMergedAway(snapshot.hidden);
    setAreaCorridorDecisions(snapshot.decisions);
    useCandidateAsDraft(osmCandidates[snapshot.first],snapshot.first);
    setAreaAction('review');setMergedCorridor(null);setMergeCorridor(null);
    setDraftGeometryRevision(n=>n+1);
    setOsmStatus('Senaste sammanfogningen ångrad. Tidigare korridorer återställda.');
  };
  const confirmCorridorMerge=()=>{
    if(!mergedCorridor)return;
    const {first,second,coordinates}=mergedCorridor;
    setOsmQueue(q=>invalidateAreaApprovals(q,stopAreaSelected,i=>i.corridor===first||i.corridor===second));
    const readAnchors=(index:number)=>draftAreaCorridorRef.current===index?osmAnchorSource.current.getFeatures().map(f=>({coordinates:[...f.getGeometry()!.getCoordinates()],endpoint:Number(f.get('endpoint_index')),wayId:String(f.get('osm_way_id')??''),suggestedWayId:String(f.get('suggested_way_id')??''),nodeId:f.get('existing_node_id')==null?null:String(f.get('existing_node_id'))})):areaDraftsRef.current[index]?.anchors??[];
    const liveIndex=draftAreaCorridorRef.current;
    const liveLine=osmDraftSource.current.getFeatures()[0]?.getGeometry();
    if(liveIndex!==null&&liveLine)areaDraftsRef.current[liveIndex]={...corridorTags(areaDraftsRef.current[liveIndex]),coordinates:liveLine.getCoordinates().map(p=>[...p]),anchors:readAnchors(liveIndex)};
    mergeHistoryRef.current.push(captureMergeSnapshot(first,second,{drafts:areaDraftsRef.current,decisions:areaCorridorDecisions,hidden:mergedAway,rejected:rejectedAreaAnchorsRef.current}));
    const previous=[...readAnchors(first),...readAnchors(second)];
    const anchors=mergeAnchors(coordinates,previous);
    draftAreaCorridorRef.current=null;
    areaDraftsRef.current[first]={...corridorTags(areaDraftsRef.current[first]),coordinates,anchors};
    setMergedAway(old=>({...old,[second]:first}));
    setAreaCorridorDecisions(old=>mergedDecisions(old,first,second));
    useCandidateAsDraft(osmCandidates[first],first);
    setMergedCorridor(null);setMergeCorridor(null);setAreaAction('review');
    setOsmStatus('Korridor '+(first+1)+' och '+(second+1)+' sammanfogade. Granska anslutningarna före godkännande.');
    setDraftGeometryRevision(n=>n+1);
  };
  const [draftGeometryRevision,setDraftGeometryRevision]=useState(0);
  useEffect(()=>{
    const storage=areaStorageRef.current;
    if(!storage||storage.area!==stopAreaSelected||sidebarPerspective!=='areas'||!osmCandidates.length)return;
    const index=draftAreaCorridorRef.current;
    const line=osmDraftSource.current.getFeatures()[0]?.getGeometry();
    if(index!==null&&line instanceof LineString){
      areaDraftsRef.current[index]={...corridorTags(areaDraftsRef.current[index]),coordinates:line.getCoordinates().map(p=>[...p]),anchors:osmAnchorSource.current.getFeatures().map(f=>({coordinates:[...f.getGeometry()!.getCoordinates()],endpoint:Number(f.get('endpoint_index')),wayId:String(f.get('osm_way_id')??''),nodeId:f.get('existing_node_id')==null?null:String(f.get('existing_node_id')),suggestedWayId:String(f.get('suggested_way_id')??'')}))};
    }
    const drafts=Object.entries(areaDraftsRef.current).map(([key,d])=>({identity:{...storage,corridor:Number(key)},draft:{coordinates:d.coordinates,anchors:d.anchors.map(a=>({endpoint:a.endpoint,wayId:a.wayId,position:a.coordinates,nodeId:a.nodeId??undefined}))}}));
    const review={
      signature:storage.signature,
      drafts:areaDraftsRef.current,
      rejected:rejectedAreaAnchorsRef.current,
      history:mergeHistoryRef.current,
      hidden:mergedAway,
      decisions:areaCorridorDecisions
    };

    const updateQueue=(q:typeof osmQueue)=>
      drafts.reduce(
        (next,{identity,draft})=>
          invalidateChangedGeometry(next,identity,draft),
        q
      );

    try{
      if(sharedSession){
        saveSharedAreaReview(
          sharedSession,
          storage.area,
          review,
          updateQueue
        );
      }else{
        setOsmQueue(updateQueue);
        saveAreaReview(reviewStorage,storage.area,review);
      }
    }catch(error){
      setOsmStatus(
        'Områdesgranskningen kunde inte sparas: '+String(error)
      );
    }
  },[draftGeometryRevision,anchorRevision,draftAreaCorridor,osmCandidates,sidebarPerspective,stopAreaSelected,mergedAway,areaCorridorDecisions,areaTagRevision]);

  // Flush after the area persistence effect has staged its changes.
  useEffect(()=>{
    if(!sharedSession)return;

    const state=sharedSession.getState();

    if(state.status==='ready'&&state.dirty){
      void sharedSession.flush();
    }
  });


  useEffect(()=>{
    if(sidebarPerspective!=='areas')return;
    for(const feature of osmCandidateSource.current.getFeatures()){
      const index=Number(feature.get('candidate_index'));
      if(index<0||!osmCandidates[index])continue;
      const live=draftAreaCorridorRef.current===index?osmDraftSource.current.getFeatures()[0]?.getGeometry():null;
      const saved=areaDraftsRef.current[index];
      const coords=live?.getCoordinates()??saved?.coordinates??osmCandidates[index].line.getCoordinates();
      const geometry=feature.getGeometry();
      if(geometry instanceof LineString)geometry.setCoordinates(coords);
    }
  },[draftGeometryRevision,draftAreaCorridor,osmCandidates,sidebarPerspective]);
  useEffect(()=>{const source=osmDraftSource.current;const changed=()=>setDraftGeometryRevision(n=>n+1);source.on('changefeature',changed);return()=>{source.un('changefeature',changed);};},[]);
  const areaEditedLength=(index:number)=>{const live=draftAreaCorridorRef.current===index?osmDraftSource.current.getFeatures()[0]?.getGeometry():null;const saved=areaDraftsRef.current[index];const line=live??(saved?new LineString(saved.coordinates):null);return line?getGeographicLength(line,{projection:'EPSG:3857'}):null;};
  const updateCorridorTags=(index:number,patch:Partial<ReturnType<typeof corridorTags>>)=>{
    const storage=areaStorageRef.current;
    const draft=areaDraftsRef.current[index];
    if(!storage||storage.area!==stopAreaSelected||!draft)return;
    const tags={...corridorTags(draft),...patch};
    areaDraftsRef.current[index]={...draft,...tags};
    setOsmQueue(q=>invalidateChangedTags(q,{...storage,corridor:index},tags));
    setAreaTagRevision(n=>n+1);
  };
  const validateAreaTopology=(approve=false)=>{
    if(guestMode&&approve)return;
    if(approve&&queueStorageError){setOsmStatus(queueStorageError);return;}
    if(approve&&(!areaStorageRef.current||areaStorageRef.current.area!==stopAreaSelected||osmAnalysisBusy)){setOsmStatus('Godkännande stoppat: kandidatunderlaget saknar giltig granskningsidentitet.');return;}
    if(activeOsmCandidate===null||draftAreaCorridorRef.current!==activeOsmCandidate){setOsmStatus('Öppna korridorens redigerbara utkast först.');return;}
    const line=osmDraftSource.current.getFeatures()[0]?.getGeometry();
    if(!(line instanceof LineString)){setOsmStatus('Korridoren saknar giltig geometri.');return;}
    const coords=line.getCoordinates();
    const anchors=osmAnchorSource.current.getFeatures();
    const errors=topologyErrors(line,anchors.map(anchor=>({endpoint:Number(anchor.get('endpoint_index')),position:anchor.getGeometry()?.getCoordinates(),wayId:String(anchor.get('osm_way_id')??'')})),(index,wayId)=>{
      const way=(index<2?osmWalkwaySource:osmCrossingSource).current.getFeatures().find(f=>String(f.get('osm_way_id'))===wayId);
      return way?{geometry:way.getGeometry(),ids:way.get('osm_node_ids')}:undefined;
    });
    if(approve&&errors.length){
      setOsmStatus('Förslaget kan inte godkännas: '+errors.join(' '));
      setApprovalErrorRevision(n=>n+1);
      return;
    }
    if(approve&&!errors.length){
      if(!window.confirm('Spara en godkänd ögonblicksbild av korridoren i granskningskön?'))return;
      const storage=areaStorageRef.current;
      if(!storage||storage.area!==stopAreaSelected){setOsmStatus('Godkännande stoppat: kandidatunderlaget saknar giltig granskningsidentitet.');return;}
      const identity={area:storage.area,signature:storage.signature,corridor:activeOsmCandidate};
      const entry={note:'Områdeskorridor '+(activeOsmCandidate+1),updatedAt:new Date().toISOString(),coordinates:coords.map(p=>[...p]),...corridorTags(areaDraftsRef.current[activeOsmCandidate]),anchors:anchors.map(f=>({endpoint:Number(f.get('endpoint_index')),wayId:String(f.get('osm_way_id')),position:[...f.getGeometry()!.getCoordinates()],nodeId:f.get('existing_node_id')==null?undefined:String(f.get('existing_node_id'))}))};
      if(sharedSession){
        sharedSession.update(snapshot=>{
          const areaReview=snapshot.area_review[storage.area];
          if(!areaReview)throw Error('Områdesgranskningen måste sparas före godkännande.');
          snapshot.area_review[storage.area]={...areaReview,approvalRevision:crypto.randomUUID()};
          const queue=snapshot.queue_entry as Record<string,QueueEntry>;
          snapshot.queue_entry=approveArea(queue,identity,entry);
        });
      }else{
        setOsmQueue(previous=>approveArea(previous,identity,entry));
      }
      setOsmStatus('Godkänd ögonblicksbild sparad i granskningskön.');
      return;
    }
    setOsmStatus(errors.length?'Topologikontroll: '+errors.join(' '):'Lokal topologikontroll godkänd för '+anchors.length+' anslutningar. Aktuell OSM-data måste verifieras vid export.');
  };
  const prepareAreaAnchors=()=>{
    const line=osmDraftSource.current.getFeatures()[0]?.getGeometry();
    if(!(line instanceof LineString)){setOsmStatus('Kopiera först korridoren till ett utkast.');return;}
    if(!osmWalkwayStatus.includes('tillgängliga för snappning')){setOsmStatus('OSM-gångvägar måste vara inlästa innan anslutningspunkter kan placeras.');return;}
    const coords=line.getCoordinates();
    // Endpoint indices 0 and 1 are reserved; internal anchors have independent IDs.
    const source=osmAnchorSource.current;
    for(const [index,position] of [coords[0],coords[coords.length-1]].entries()){
      if(source.getFeatures().some(f=>f.get('endpoint_index')===index))continue;
      const anchor=new Feature(new Point([...position]));
      anchor.set('area_anchor',true);
      anchor.set('endpoint_index',index);
      anchor.set('osm_way_id','');
      anchor.set('existing_node_id',null);
      source.addFeature(anchor);
    }
    let nextIndex=Math.max(1,...source.getFeatures().map(f=>Number(f.get('endpoint_index'))))+1;
    const crossings=findAreaCrossings(coords,osmCrossingSource.current.getFeatures().map(way=>({wayId:String(way.get('osm_way_id')??''),vertices:way.getGeometry()?.getCoordinates()??[],bridge:way.get('osm_bridge'),tunnel:way.get('osm_tunnel'),layer:way.get('osm_layer')})),source.getFeatures().map(f=>({position:f.getGeometry()!.getCoordinates(),wayId:f.get('osm_way_id'),suggestedWayId:f.get('suggested_way_id')})),rejectedAreaAnchorsRef.current[draftAreaCorridorRef.current??-1]??[]);
    for(const crossing of crossings){
      const anchor=new Feature(new Point(crossing.position));
      anchor.set('area_anchor',true);
      anchor.set('endpoint_index',nextIndex++);
      anchor.set('osm_way_id','');
      anchor.set('existing_node_id',null);
      anchor.set('suggested_way_id',crossing.suggestedWayId);
      source.addFeature(anchor);
    }
    setAnchorRevision(n=>n+1);
    setOsmEditMode('idle');
    setEditingOsmAnchors(true);
    setOsmStatus('Ändpunkter och föreslagna interna korsningar visas. Klicka på en intern punkt för att bekräfta den. Alt + klick avfärdar den. Korsningar med åtkomstbegränsade vägar kräver särskild bekräftelse.');
  };
  const selectReviewCase=(caseId:string)=>{
    if(caseId===selected)return;
    const geometry=osmDraftSource.current.getFeatures()[0]?.getGeometry();
    const saved=highlightedDivergence?osmQueue[highlightedDivergence]:undefined;
    const hasUnsavedDraft=Boolean(geometry&&(
      !saved||
      JSON.stringify(geometry.getCoordinates())!==JSON.stringify(saved.coordinates)||
      osmHighway!==saved.highway||
      osmSurface!==saved.surface||
      osmNote!==saved.note
    ));
    if(hasUnsavedDraft&&!window.confirm('Du har osparade ändringar i OSM-förslaget. Om du byter ärende försvinner de. Vill du fortsätta?'))return;
    setSelected(caseId);
  };
  const useGkmAsOsmDraft=()=>{
    const gkm=gkmSource.current.getFeatures().find(f=>String(f.get('case_id'))===selected);
    const geometry=gkm?.getGeometry();
    if(!geometry){setOsmStatus('Ingen GKM-geometri finns för det valda ärendet.');return;}
    let line:LineString|null=null;
    if(geometry.getType()==='LineString')line=(geometry as LineString).clone();
    else if(geometry.getType()==='MultiLineString'){
      const parts=(geometry as import('ol/geom/MultiLineString').default).getLineStrings();
      line=parts.sort((a,b)=>b.getLength()-a.getLength())[0]?.clone()??null;
    }
    if(!line){setOsmStatus('GKM-geometrin kan inte användas som linje.');return;}
    connectedDraftCandidateRef.current=null;
    osmDraftSource.current.clear();osmDraftSource.current.addFeature(new Feature(line));
    setOsmDraftCount(1);setOsmEditMode('idle');
    setOsmStatus('GKM-geometrin har kopierats som utkast. Den är inte en verifierad saknad OSM-länk. Granska och korta av vid behov.');
  };
  const currentAreaExportIds=areaStorageRef.current?.area===stopAreaSelected&&!osmAnalysisBusy
    ?areaExportSelection(osmQueue,stopAreaSelected,areaStorageRef.current?.signature??'',osmCandidates.length,areaCorridorDecisions,mergedAway):[];
  const canExportReviews=()=>
    !guestMode&&getReviewSafety(sharedSession?.getState()??null).canExport;

  const exportPausedMessage=
    guestMode?'Logga in för att exportera granskningsförslag.':'Export är pausad tills alla ändringar har sparats.';

  const exportOsmChange=async(ids:string[]=osmExportSelection,area?:string)=>{
    if(!canExportReviews()){
      setQueueExportStatus(exportPausedMessage);
      return;
    }
    if(exportBusyRef.current)return;
    const selectedEntries=selectedApprovals(osmQueue,ids);
    if(!selectedEntries.length){setQueueExportStatus('Markera minst ett godkänt förslag för .osc-export.');return;}
    const changes=new Map<string,VerifiedWay>();
    exportBusyRef.current=true;
    setQueueExportStatus('Verifierar aktuell OSM-data…');
    try{
      const usedWays=requiredWayIds(selectedEntries);
      const files=new Set<string>();
      for(const {id,entry} of selectedEntries){
        if(!entry.anchors?.length)continue;
        const entryFiles=entry.areaIdentity
          ? [areaOsmFile(entry.areaIdentity.area)].filter((file):file is string=>file!==null)
          : routeOsmFiles(data?.cases.find(c=>c.case_id===entry.caseId)?.stop_areas);
        if(!entryFiles.length)throw new Error('Lokalt OSM-underlag saknas för förslag '+id+'.');
        entryFiles.forEach(file=>files.add(file));
      }
      const walkways=usedWays.size ? (await loadOsmFiles([...files])).features : [];
      for(const wayId of usedWays){
        const feature=walkways.find(f=>String(f.properties?.osm_id)===wayId);
        const vertices=feature?.geometry?.coordinates?.map(p=>fromLonLat(p));
        const rawIds=feature?.properties?.osm_node_ids;
        const verified=await verifyOsmWay(wayId,vertices,rawIds);
        const localTags=feature?.properties;
        if(!localTags)throw new Error('OSM-way '+wayId+' saknar lokalt taggunderlag.');
        verifyReviewTags(wayId,localTags,verified.tags);
        changes.set(wayId,verified);
      }
      if(!exportSnapshotIsCurrent(osmQueueRef.current,selectedEntries))throw new Error('Ett markerat förslag har ändrats under exporten. Kontrollera godkännanden och försök igen.');
      if(!canExportReviews())throw new Error(exportPausedMessage);
      const {xml,modifiedWayCount}=generateOsmChange(selectedEntries,changes);
      const url=URL.createObjectURL(new Blob([xml],{type:'application/xml'}));
      const link=document.createElement('a');link.href=url;link.download=area?'osm-area-'+area+'-'+selectedEntries.length+'-corridors.osc':'osm-approved-'+selectedEntries.length+'-proposals.osc';link.click();URL.revokeObjectURL(url);
      setQueueExportStatus('OSMChange (.osc) skapad för '+selectedEntries.length+' godkända förslag och '+modifiedWayCount+' ändrade befintliga OSM-vägar. Granska innan eventuell publicering.');
    }catch(error){setQueueExportStatus('Bulkexport stoppad: '+String(error));}finally{exportBusyRef.current=false;}
  };
  const exportOsmDraft=async()=>{
    if(!canExportReviews()){
      setOsmStatus(exportPausedMessage);
      return;
    }
    const draft=osmDraftSource.current.getFeatures()[0]?.getGeometry();
    if(!draft||draft.getCoordinates().length<2){setOsmStatus('Ingen giltig linje att exportera.');return;}
    const coordinates=draft.getCoordinates();
    if(connectedDraftCandidateRef.current&&connectedDraftCandidateRef.current!==highlightedDivergence){
      setOsmStatus('Välj utkastets ursprungliga kandidat före export.');return;
    }
    const attached=Boolean(connectedDraftCandidateRef.current&&connectedDraftCandidateRef.current===highlightedDivergence);
    const anchors=osmAnchorSource.current.getFeatures();
    if(attached&&anchors.length!==2){setOsmStatus('Båda OSM-anslutningarna måste finnas före export.');return;}
    const escape=(value:string)=>value.replace(/&/g,'&amp;').replace(/"/g,'&quot;').replace(/</g,'&lt;').replace(/>/g,'&gt;');
    const nodeXml:string[]=[];
    const refs:string[]=[];
    const wayChanges=new Map<string,{ids:string[];insertions:Array<{after:number;id:string;fraction:number}>;tags:Array<[string,string]>;version:string|null}>();
    let nextId=-1;
    const newNode=(coordinate:number[])=>{
      const id=String(nextId--);
      const [lon,lat]=toLonLat(coordinate);
      nodeXml.push('  <node id="'+id+'" lat="'+lat.toFixed(8)+'" lon="'+lon.toFixed(8)+'" visible="true" />');
      return id;
    };
    const closestSegment=(vertices:number[][],point:number[])=>{
      let best={index:-1,distance:Infinity,fraction:0};
      for(let i=0;i<vertices.length-1;i++){
        const x=vertices[i+1][0]-vertices[i][0],y=vertices[i+1][1]-vertices[i][1];
        const length=x*x+y*y;
        if(!length)continue;
        const fraction=Math.max(0,Math.min(1,((point[0]-vertices[i][0])*x+(point[1]-vertices[i][1])*y)/length));
        const distance=Math.hypot(point[0]-vertices[i][0]-fraction*x,point[1]-vertices[i][1]-fraction*y);
        if(distance<best.distance)best={index:i,distance,fraction};
      }
      return best;
    };
    const anchorIds=new Map<number,string>();
    if(attached){
      for(const endpoint of [0,1]){
        const anchor=anchors.find(feature=>feature.get('endpoint_index')===endpoint);
        const position=anchor?.getGeometry()?.getCoordinates();
        if(!position){setOsmStatus('Anslutningspunkt saknar koordinater.');return;}
        const wayId=String(anchor?.get('osm_way_id')??'');
        const way=osmWalkwaySource.current.getFeatures().find(feature=>String(feature.get('osm_way_id'))===wayId);
        const vertices=way?.getGeometry()?.getCoordinates();
        const rawIds=way?.get('osm_node_ids') as unknown;
        if(!way||!vertices||!Array.isArray(rawIds)||rawIds.length!==vertices.length||!rawIds.every(id=>typeof id==='number'&&Number.isSafeInteger(id)&&id>0)||! /^\d+$/.test(wayId)){
          setOsmStatus('Export stoppad: OSM-way '+wayId+' saknar fullständig och verifierbar nodlista.');
          return;
        }
        const segment=closestSegment(vertices,position);
        if(segment.index<0||segment.distance>0.3){setOsmStatus('Export stoppad: anslutningen ligger inte på OSM-way '+wayId+'.');return;}
        const ids=rawIds.map(String);
        let nodeId:string;
        const selectedNode=anchor?.get('existing_node_id');
        const near=(vertex:number[])=>Math.hypot(vertex[0]-position[0],vertex[1]-position[1])<0.15;
        const existingIndex=selectedNode==null?vertices.findIndex(near):ids.indexOf(String(selectedNode));
        if(selectedNode!=null&&(existingIndex<0||!near(vertices[existingIndex]))){
          setOsmStatus('Export stoppad: vald OSM-nod saknas eller har flyttats.');return;
        }
        if(existingIndex>=0){
          nodeId=ids[existingIndex];
        }else{
          nodeId=newNode(position);
          const record=wayChanges.get(wayId)??{ids,insertions:[],tags:[],version:null};
          record.insertions.push({after:segment.index,id:nodeId,fraction:segment.fraction});
          wayChanges.set(wayId,record);
        }
        anchorIds.set(endpoint,nodeId);
      }
    }
    coordinates.forEach((coordinate,index)=>{
      const endpoint=index===0?0:index===coordinates.length-1?1:null;
      const id=endpoint!==null?anchorIds.get(endpoint):undefined;
      refs.push(id??newNode(coordinate));
    });
    // JOSM requires the actual OSM version and original tags for modified ways.
    // Fetch fresh OSM XML, and stop rather than exporting an incomplete way.
    const currentWays=new Map<string,{version:string;tags:Array<[string,string]>;ids:string[]}>();
    try{
      const usedWays=new Set(attached?anchors.map(a=>String(a.get('osm_way_id'))):[]);
      for(const wayId of usedWays){
        const feature=osmWalkwaySource.current.getFeatures().find(f=>String(f.get('osm_way_id'))===wayId);
        if(!feature)throw Error('OSM-väg saknas i underlaget.');
        const verified=await verifyOsmWay(wayId,feature.getGeometry()?.getCoordinates(),feature.get('osm_node_ids'));
        verifyReviewTags(wayId,feature.get('osm_review_tags'),verified.tags);
        currentWays.set(wayId,verified);
      }
    }catch(error){setOsmStatus('Export stoppad: kunde inte verifiera aktuell OSM-data. '+String(error));return;}
    const modifiedWays:string[]=[];
    for(const [wayId,record] of wayChanges){
      const ids=[...record.ids];
      for(const insertion of [...record.insertions].sort((x,y)=>y.after-x.after||y.fraction-x.fraction)){
        ids.splice(insertion.after+1,0,insertion.id);
      }
      const current=currentWays.get(wayId)!;
      modifiedWays.push('  <way id="'+wayId+'" version="'+current.version+'" visible="true" action="modify">',
        ...ids.map(id=>'    <nd ref="'+id+'" />'),
        ...current.tags.map(([key,value])=>'    <tag k="'+escape(key)+'" v="'+escape(value)+'" />'),
        '  </way>');
    }
    // Verify topology in the actual exported node lists, not just in the map.
    if(attached){
      const exportedWayNodes=new Map<string,string[]>();
      for(const [wayId,record] of wayChanges){
        const ids=[...record.ids];
        for(const insertion of [...record.insertions].sort((x,y)=>y.after-x.after||y.fraction-x.fraction)){
          ids.splice(insertion.after+1,0,insertion.id);
        }
        exportedWayNodes.set(wayId,ids);
      }
      for(const endpoint of [0,1]){
        const anchor=anchors.find(feature=>feature.get('endpoint_index')===endpoint);
        const wayId=String(anchor?.get('osm_way_id')??'');
        const nodeId=anchorIds.get(endpoint);
        const wayNodes=exportedWayNodes.get(wayId)??osmWalkwaySource.current.getFeatures()
          .find(feature=>String(feature.get('osm_way_id'))===wayId)?.get('osm_node_ids') as unknown;
        if(!nodeId||!refs.includes(nodeId)||!Array.isArray(wayNodes)||!wayNodes.map(String).includes(nodeId)){
          setOsmStatus('Export stoppad: topologikontrollen misslyckades för anslutning '+(endpoint+1)+' till OSM-way '+wayId+'.');
          return;
        }
      }
    }
    const tags=[['highway',osmHighway],...(osmSurface?[['surface',osmSurface]]:[])];
    const xml=['<?xml version="1.0" encoding="UTF-8"?>',
      '<osm version="0.6" generator="GKM-OSM-review" upload="false">',
      ...nodeXml,'  <way id="'+nextId+'" visible="true">',
      ...refs.map(ref=>'    <nd ref="'+ref+'" />'),
      ...tags.map(([key,value])=>'    <tag k="'+escape(key)+'" v="'+escape(value)+'" />'),
      '  </way>',...modifiedWays,'</osm>'].join('\n');
    const url=URL.createObjectURL(new Blob([xml],{type:'application/xml'}));
    if(!canExportReviews()){
      URL.revokeObjectURL(url);
      setOsmStatus(exportPausedMessage);
      return;
    }
    const link=document.createElement('a');link.href=url;link.download='osm-review-'+selected+'.osm';link.click();URL.revokeObjectURL(url);
    setOsmStatus('Topologikontroll godkänd för båda anslutningarna. JOSM-granskningsfil exporterad med '+wayChanges.size+' verifierade befintliga OSM-vägar och delade anslutningsnoder. Kontrollera förslaget i JOSM före eventuell uppladdning.');
  };
  useEffect(()=>{
    if(!data||!selected||!mapRef.current)return;
    const format = new GeoJSON();
    const activeIds = sidebarPerspective==='areas' && stopAreaSelected ? new Set(data.cases.filter(c=>c.stop_areas?.some(a=>a.gid===stopAreaSelected)).map(c=>c.case_id)) : clusterId&&showClusterAll ? new Set(clusters.find(c=>c.cluster_id===clusterId)?.case_ids??[]) : new Set([selected]);
    const load=(collection:FeatureCollection,source:VectorSource,visible:boolean)=>{
      source.clear();if(!visible)return;
      const features=format.readFeatures(collection,{dataProjection:'EPSG:4326',featureProjection:'EPSG:3857'}).filter(f=>activeIds.has(String(f.get('case_id'))));
      source.addFeatures(features);
    };
    load(data.gkm,gkmSource.current,showGkm);load(data.otp,otpSource.current,showOtp);
    for(const source of [gkmSource.current,otpSource.current])source.changed();if(data.add){load(data.add,addSource.current,showAdd);const features=addSource.current.getFeatures();for(const feature of features){const role=feature.get('geometry_role');if((addGeometryMode==='overlap'&&role==='source')||(addGeometryMode==='source'&&role==='overlap'))addSource.current.removeFeature(feature);}}else addSource.current.clear();
    stopSource.current.clear();
    if(showPoints){
      const points=format.readFeatures(data.stop_points??{type:'FeatureCollection',features:[]},{dataProjection:'EPSG:4326',featureProjection:'EPSG:3857'}).filter(f=>activeIds.has(String(f.get('case_id'))));
      if(sidebarPerspective==='areas'&&stopAreaSelected){
        const unique=uniqueAreaStopPoints(points.map(feature=>({stop_point_id:feature.get('stop_point_id'),feature})));
        for(const {feature} of unique)feature.set('area_stop_marker',true);
        stopSource.current.addFeatures(unique.map(p=>p.feature));
      }else {
        stopSource.current.addFeatures(points);
        if(sidebarPerspective==='routes'&&showGkm){
          for(const endpoint of missingGkmEndpoints(selected,data.gkm.features,data.stop_points?.features??[])){
            stopSource.current.addFeature(new Feature({geometry:new Point(fromLonLat(endpoint.coordinates)),gkm_endpoint:true,case_id:selected}));
          }
        }
      }
    }
    stopSource.current.changed();
    setPointInfo(null);
    mapRef.current.getOverlays().item(0)?.setPosition(undefined);
    const extent=createEmpty();
    for(const source of [gkmSource.current,otpSource.current,stopSource.current]){
      const sourceExtent=source.getExtent();
      if(sourceExtent&&!isEmpty(sourceExtent))extend(extent,sourceExtent);
    }
    if(!isEmpty(extent)){
      const view=mapRef.current.getView();
      const scope=sidebarPerspective==='areas'?'area:'+stopAreaSelected:'route:'+selected+':'+clusterId+':'+showClusterAll;
      if(mapScopeRef.current===scope)return;
      const first=mapScopeRef.current===null;
      mapScopeRef.current=scope;
      if(first){
        const saved=initialMapPosition;
        if(Array.isArray(saved?.center)&&saved.center.length===2&&saved.center.every(Number.isFinite)&&Number.isFinite(saved.zoom)){
          view.cancelAnimations();view.setCenter(saved.center);view.setZoom(saved.zoom);return;
        }
      }
      view.fit(extent,{padding:[80,80,80,80],maxZoom:18,duration:250});
    }
  },[data,selected,showGkm,showOtp,showAdd,showPoints,addGeometryMode,clusterId,showClusterAll,clusters,sidebarPerspective,stopAreaSelected]);
  useEffect(()=>{
    const frame = requestAnimationFrame(()=>{
      mapRef.current?.updateSize();
    });
    return ()=>cancelAnimationFrame(frame);
  },[reviewPanelOpen]);

  useEffect(()=>{
    baseLayerRef.current?.setSource(baseMap==='osm'?new OSM():baseMap!=='aerial'?new TileWMS({
      url:baseMap==='lm-ortho16-text'
        ?'https://kartsidan-gs.vasttrafik.se/geoserver/wms'
        :'https://kartsidan-gs.vasttrafik.se/geoserver/externaWMS/wms',
      params:{
        LAYERS:{
          'lm-topo':'LM_topo_skikt_grupp',
          'lm-topo-muted':'topowebbkartan_nedtonad',
          'lm-ortho16':'Ortofoto_0.16',
          'lm-ortho16-text':'LM_Orto_016_text',
          'lm-ortho25':'Ortofoto_0.25'
        }[baseMap],
        VERSION:'1.3.0',
        FORMAT:'image/png',
        TILED:true
      },
      serverType:'geoserver',
      attributions:'© Lantmäteriet | Västtrafik',
      wrapX:false
    }):new XYZ({url:'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',attributions:'Tiles © Esri, Maxar, Earthstar Geographics, and the GIS User Community',maxZoom:19,crossOrigin:'anonymous'}));
  },[baseMap]);
  const hasAddData=Boolean(data?.cases.some(c=>typeof c.contains_add==='boolean'));
  const selectedCase=data?.cases.find(c=>c.case_id===selected);
  const review=reviews[selected] ?? {decision:'',reason:'',comment:'',reviewer:''};
  const endpointHints = useMemo(() => selected && data
    ? gkmEndpointHints(selected, data.gkm.features, data.stop_points?.features ?? [])
    : [], [data, selected]);
  const referenceDismissed = review.decision === 'NO_OSM_ACTION' && review.reason === 'GKM_REFERENCE';
  function toggleReferenceDecision() {
    if (!selected || reviewStorageError) return;
    if (!referenceDismissed && (review.decision || review.reason) &&
        !window.confirm('Ersätt den tidigare sträckbedömningen med Ingen OSM-åtgärd?')) return;
    setReviews(previous => {
      const next = {...previous};
      if (referenceDismissed && !review.comment && !review.reviewer) {
        delete next[selected];
      } else {
        next[selected] = {
          ...review,
          decision: referenceDismissed ? '' : 'NO_OSM_ACTION',
          reason: referenceDismissed ? '' : 'GKM_REFERENCE'
        };
      }
      return next;
    });
  }
  const update=(key:keyof Review,value:string)=>setReviews(prev=>({...prev,[selected]:{...review,[key]:value}}));
  const [comparisonMode,setComparisonMode]=useState<'distance'|'time'>('distance');
  const [addFilter,setAddFilter]=useState<'all'|'yes'|'no'|'unknown'>('all');

  const [comparableOnly,setComparableOnly] = useState(false);
  const isComparable=(c:Case)=>isComparableFilter(c);
  const lengthMatches=(c:Case)=>lengthMatchesFilter(c,lengthRange,comparisonMode);
  const qualityMatches=(c:Case)=>qualityMatchesFilter(c, qualityFilter);
  const addMatches=(c:Case)=>addMatchesFilter(c, addFilter);
  const classifyCase=(c:Case)=>classifyForMode(c,comparisonMode);
  const categoryLabel=(value:string)=>{const labels:Record<string,string>={SIMILAR:'Likvärdig tid (±10 %)',SLIGHTLY_SHORT:'OTP 10–25 % snabbare',MODERATELY_SHORT:'OTP 25–50 % snabbare',VERY_SHORT:'OTP över 50 % snabbare',LONGER:'OTP över 10 % långsammare',OTHER:'Övriga/ej tidsjämförbara'};return comparisonMode==='time'?(labels[value]??categoryOptions.find(o=>o.value===value)?.label??value):(categoryOptions.find(o=>o.value===value)?.label??value);};
  const municipalities=useMemo(()=>{const m=new globalThis.Map<string,string>();for(const c of data?.cases??[])for(const v of c.municipalities??[])m.set(v.number,v.name);return [...m].sort((a,b)=>a[1].localeCompare(b[1],'sv'));},[data]);
  const municipalityCounts=useMemo(()=>{const result:Record<string,number>={};for(const c of data?.cases??[]){if((filter!=='ALL'&&classifyCase(c)!==filter)||!addMatches(c)||!qualityMatches(c)||!lengthMatches(c)||(comparableOnly&&!isComparable(c)))continue;const ids=c.municipalities?.map(m=>m.number)??[];for(const id of new Set(ids.length?ids:['UNKNOWN']))result[id]=(result[id]??0)+1;}return result;},[data,filter,addFilter,comparisonMode,qualityFilter,lengthRange,comparableOnly]);
  const isSelectedDeviation=(c:Case)=>isDeviationForMode(c,comparisonMode);
  const stopAreaMatches=(c:Case)=>stopAreaMatchesFilter(c, stopAreaSelected);
  const municipalityMatches=(c:Case)=>municipalityMatchesFilter(c, municipalitiesSelected);
  const clusterIds=useMemo(()=>new Set(clusters.find(c=>c.cluster_id===clusterId)?.case_ids??[]),[clusters,clusterId]);
  useEffect(()=>{const q=caseQuery.trim().toLowerCase();if(!q.includes('_s')||!divergenceData||!data)return;const matches=divergenceData.features.filter(f=>String(f.properties?.candidate_id??'').toLowerCase()===q);if(!matches.length){setCandidateSearchMessage('Inget kandidat-ID matchar sökningen.');return;}const ids=new Set(matches.flatMap(f=>Array.isArray(f.properties?.affected_pair_ids)?f.properties.affected_pair_ids:[]));let cancelled=false;(async()=>{for(const c of data.cases){const parts=[String(c.start_gid).trim(),String(c.end_gid).trim()].sort();const digest=await crypto.subtle.digest('SHA-1',new TextEncoder().encode(parts.join('|')));const pairId=Array.from(new Uint8Array(digest)).map(b=>b.toString(16).padStart(2,'0')).join('').slice(0,20);if(cancelled)return;if(ids.has(pairId)){setCaseQuery('');setSelected(c.case_id);setTab('osm');setHighlightedDivergence(q);setCandidateSearchMessage('Kandidat '+q+' hittad och granskningsärendet valt.');return;}}setCandidateSearchMessage('Kandidaten finns, men inget granskningsärende matchar.');})();return()=>{cancelled=true;};},[caseQuery,divergenceData,data]);
  const areaOptions=useMemo(()=>{
    const groups=new Map<string,{gid:string;name:string|null;cases:Case[]}>();
    for(const c of data?.cases??[])for(const a of c.stop_areas??[]){
      if(!groups.has(a.gid))groups.set(a.gid,{gid:a.gid,name:a.name,cases:[]});
      groups.get(a.gid)!.cases.push(c);
    }
    const query=areaQuery.trim().toLocaleLowerCase('sv');
    return [...groups.values()].filter(a=>(!query||(a.name??'').toLocaleLowerCase('sv').includes(query)||a.gid.includes(query))
      &&(!areaDeviationOnly||a.cases.some(c=>isSelectedDeviation(c)))
      &&a.cases.some(c=>municipalityMatches(c)&&qualityMatches(c)))
      .sort((a,b)=>(a.name??a.gid).localeCompare(b.name??b.gid,'sv'));
  },[data,areaQuery,areaDeviationOnly,comparisonMode,municipalitiesSelected,qualityFilter]);
  const stopLabels=useMemo(()=>{const labels=new Map<string,string>();for(const f of data?.stop_points?.features??[]){const p=f.properties;const id=String(p?.stop_point_id??"");const label=String(p?.designation??"").trim();if(id&&label)labels.set(id,label);}return labels;},[data]);
  const stopOptions=useMemo(()=>Array.from(new Set((data?.cases??[]).filter(c=>c.stop_areas?.some(a=>a.gid===stopAreaSelected)).flatMap(c=>[c.start_gid,c.end_gid]))).sort((a,b)=>(stopLabels.get(a)??a).localeCompare(stopLabels.get(b)??b,"sv",{numeric:true})),[data,stopAreaSelected,stopLabels]);
  const activeStopPoint=stopPointFilter?.area===stopAreaSelected?stopPointFilter?.id??"":"";
  useEffect(()=>{setStopPointFilter(null);},[stopAreaSelected]);
  const cases=useMemo(()=>data?.cases.filter(c=>(!activeStopPoint||c.start_gid===activeStopPoint||c.end_gid===activeStopPoint)&&matchesCase(c,{clusterId,clusterIds,municipalitiesSelected,stopAreaSelected,deviationsOnly,addFilter,qualityFilter,lengthRange,comparableOnly,filter,comparisonMode,caseQuery}))??[],[data,filter,municipalitiesSelected,stopAreaSelected,deviationsOnly,addFilter,comparisonMode,qualityFilter,lengthRange,comparableOnly,clusterId,clusterIds,caseQuery,activeStopPoint]);
  const counts=useMemo(()=>Object.fromEntries(categoryOptions.map(option=>[option.value,data?.cases.filter(c=>((!municipalitiesSelected.length||municipalitiesSelected.some(number=>number==='UNKNOWN'?!(c.municipalities?.length):c.municipalities?.some(m=>m.number===number))))&&addMatches(c)&&qualityMatches(c)&&lengthMatches(c)&&(!comparableOnly||isComparable(c))&&(option.value==='ALL'||classifyCase(c)===option.value)).length??0])),[data,municipalitiesSelected,addFilter,comparisonMode,qualityFilter,lengthRange,comparableOnly]);

  const activeFilterCount=[
    qualityFilter!=="ALL",
    comparableOnly&&![
      "HIGH_GEOMETRY_AGREEMENT",
      "PARTIAL_GEOMETRY_AGREEMENT",
      "LOW_GEOMETRY_AGREEMENT"
    ].includes(qualityFilter),
    addFilter!=="all",
    municipalitiesSelected.length>0,
    Boolean(stopAreaSelected),
    deviationsOnly,
    lengthRange!==null,
    filter!=="ALL",
    Boolean(clusterId),
    Boolean(caseQuery.trim()),
    Boolean(activeStopPoint)
  ].filter(Boolean).length;
  const clearAllFilters=()=>{
    setQualityFilter("ALL");
    setFilter("ALL");
    setAddFilter("all");
    setLengthRange(null);
    setComparableOnly(false);
    setMunicipalitiesSelected([]);
    setStopAreaSelected("");
    setDeviationsOnly(false);
    setMunicipalityQuery("");
    setCaseQuery("");
    setStopPointFilter(null);
    setClusterId("");
    setShowClusterAll(false);
    setVisibleLimit(150);
  };
  const openOverviewSelection=(selection:OverviewSelection={})=>{
    clearAllFilters();
    const f=overviewFilters(selection,comparisonMode);
    setQualityFilter(f.qualityFilter);
    setAddFilter(f.addFilter);
    setLengthRange(f.lengthRange);
    setComparableOnly(f.comparableOnly);
    setMunicipalitiesSelected(f.municipalitiesSelected);
    setStopAreaSelected(f.stopAreaSelected);
    setDeviationsOnly(f.deviationsOnly);
    setComparisonMode(f.comparisonMode);
    const first=data?.cases.find(c=>matchesCase(c,f));
    setSelected(first?.case_id??"");
    setActiveView("map");
    requestAnimationFrame(()=>mapRef.current?.updateSize());
  };
  useEffect(()=>{if(cases.length&&!cases.some(c=>c.case_id===selected))setSelected(cases[0].case_id);},[cases,selected]);
  const reviewed=Object.values(reviews).filter(r=>r.decision).length;
  const [tab,setTab]=useState<'information'|'comparison'|'osm'>(initialWorkspace.tab==='osm'||initialWorkspace.tab==='comparison'?initialWorkspace.tab:'information');
  useEffect(()=>{
    if(!data||!selected)return;
    if(guestMode)return;try{localStorage.setItem('gkm-workspace-v1',JSON.stringify({activeView,area:stopAreaSelected,perspective:sidebarPerspective,tab,selected,corridor:activeOsmCandidate??(!restoredAnalysisRef.current?initialWorkspace.corridor:null),analyzed:osmCandidates.length>0||(!restoredAnalysisRef.current&&initialWorkspace.analyzed)}));}catch(error){console.error('Kunde inte spara arbetsläge',error);}
  },[data,selected,activeView,stopAreaSelected,sidebarPerspective,tab,activeOsmCandidate,osmCandidates]);
  useEffect(()=>{
    if(pendingAreaOpen||!data||!selected||restoredAnalysisRef.current||!initialWorkspace.analyzed||sidebarPerspective!=='areas'||!stopAreaSelected||stopAreaSelected!==initialWorkspace.area)return;
    void analyzeStopAreaOsm();
  },[data,selected,sidebarPerspective,stopAreaSelected]);

  const openQueueEntry=(id:string)=>{
    setQueueOpenError('');
    const entry=osmQueue[id];
    if(!entry)return;
    if(id.startsWith('area:')||entry.areaIdentity){
      const identity=entry.areaIdentity;
      if(!identity){setQueueOpenError('Äldre områdesförslag saknar säker korridoridentitet. Öppna området och granska korridoren på nytt.');return;}
      if(!data?.cases.some(c=>c.stop_areas?.some(a=>a.gid===identity.area))){setQueueOpenError('Förslagets hållplatsområde finns inte i aktuellt underlag.');return;}
      setPendingAreaOpen(id);
      setSidebarPerspective('areas');setStopAreaSelected(identity.area);
      setActiveView('map');setReviewPanelOpen(true);setTab('osm');
      return;
    }
    if(!entry.caseId||!data?.cases.some(c=>c.case_id===entry.caseId)){setQueueOpenError('Förslagets sträcka finns inte i aktuellt underlag.');return;}
    setPendingAreaOpen(null);
    setPendingRouteOpen(id);
    setSidebarPerspective('routes');setSelected(entry.caseId);
    setActiveView('map');setReviewPanelOpen(true);setTab('osm');
  };
  useEffect(()=>{
    if(!pendingRouteOpen||sidebarPerspective!=='routes')return;
    const entry=osmQueueRef.current[pendingRouteOpen];
    if(!entry||entry.caseId!==selected)return;
    restoreOsmQueueEntry(pendingRouteOpen);
    setPendingRouteOpen(null);
  },[pendingRouteOpen,sidebarPerspective,selected]);
  const pendingAnalysisRef=useRef<string|null>(null);
  useEffect(()=>{
    if(!pendingAreaOpen){pendingAnalysisRef.current=null;return;}
    const entry=osmQueueRef.current[pendingAreaOpen];
    const identity=entry?.areaIdentity;
    if(!identity||sidebarPerspective!=='areas'||stopAreaSelected!==identity.area)return;
    if(osmAnalysisBusy)return;
    const storage=areaStorageRef.current;
    if(!storage||storage.area!==identity.area||!osmCandidates.length){
      if(pendingAnalysisRef.current===pendingAreaOpen){
        setOsmStatus('Kunde inte öppna områdesförslaget: kandidatunderlag eller sparad granskning saknas.');
        setPendingAreaOpen(null);return;
      }
      pendingAnalysisRef.current=pendingAreaOpen;
      void analyzeStopAreaOsm().finally(()=>setAnchorRevision(n=>n+1));
      return;
    }
    const result=reopenAreaApproval(entry,storage.area,storage.signature,osmCandidates.length,mergedAway,areaDraftsRef.current);
    setPendingAreaOpen(null);
    if(!result.ok){setOsmStatus(result.reason);return;}
    if(draftAreaCorridorRef.current!==result.corridor)areaDraftsRef.current[result.corridor]=result.draft;
    setAreaAction('review');setShowRejectedCorridors(true);
    useCandidateAsDraft(osmCandidates[result.corridor],result.corridor);
    setOsmStatus('Sparat områdesförslag öppnat. Aktuellt utkast har företräde framför godkänd snapshot.');
  },[pendingAreaOpen,sidebarPerspective,stopAreaSelected,osmAnalysisBusy,osmCandidates,mergedAway,anchorRevision]);
  const selectedGeometry=inspected==='gkm'?data?.gkm:inspected==='otp'?data?.otp:null;
  const selectedProperties=selectedGeometry?.features.find(f=>f.properties?.case_id===selected)?.properties;
  const metricFor=(c:Case,key:string)=>{const raw=c.details?.[key];if(raw===null||raw===undefined||raw==='')return null;const n=Number(raw);return Number.isFinite(n)&&n>=0?n:null;};
  const metric=(key:string)=>{const raw=selectedCase?.details?.[key];if(raw===null||raw===undefined||raw==='')return null;const n=Number(raw);return Number.isFinite(n)&&n>=0?n:null;};
  const gkmValue=comparisonMode==='distance'?metric('gkm_distance_m'):metric('duration_seconds');
  const otpValue=comparisonMode==='distance'?metric('otp_distance_m'):metric('otp_duration_s');
  const metricFormat=(n:number|null)=>n===null?'Ej tillgängligt':comparisonMode==='distance'?n.toLocaleString('sv-SE',{maximumFractionDigits:1})+' m':Math.floor(n/60)+' min '+Math.round(n%60)+' s';
  const metricDifference=gkmValue!==null&&otpValue!==null?otpValue-gkmValue:null;
  const metricPercent=metricDifference!==null&&gkmValue!==null&&gkmValue>0?100*metricDifference/gkmValue:null;
  const comparisonFor=(c:Case)=>{const g=metricFor(c,comparisonMode==='distance'?'gkm_distance_m':'duration_seconds');const o=metricFor(c,comparisonMode==='distance'?'otp_distance_m':'otp_duration_s');if(g===null||o===null||g<=0)return 'Ingen jämförelse';const percent=(o/g-1)*100;return (percent>0?'+':'')+percent.toLocaleString('sv-SE',{maximumFractionDigits:1})+' % '+(comparisonMode==='distance'?'sträcka':'tid');};
  const qualityLabel=(value:string|undefined)=>qualityOptions.find(o=>o.value===value)?.label??'Ej klassificerad';
  const qualityPercent=(key:string)=>{
    const raw=selectedCase?.details?.[key];
    if(raw===null||raw===undefined||raw==='')return 'Ej tillgängligt';
    const n=Number(raw);
    return Number.isFinite(n)?n.toLocaleString('sv-SE',{maximumFractionDigits:1})+' %':'Ej tillgängligt';
  };
  const qualityMeters=(key:string)=>{
    const raw=selectedCase?.details?.[key];
    if(raw===null||raw===undefined||raw==='')return 'Ej tillgängligt';
    const n=Number(raw);
    return Number.isFinite(n)?n.toLocaleString('sv-SE',{maximumFractionDigits:1})+' m':'Ej tillgängligt';
  };
  const detail=(name:string,value:unknown)=><p><strong>{name}:</strong> {value===undefined||value===null||value===''?'Ej tillgängligt':String(value)}</p>;
  return <div className="app"><header style={{display:'flex',flexDirection:'row',alignItems:'center',justifyContent:'space-between',gap:16,padding:'10px 20px',minHeight:0,flexWrap:'wrap'}}>
  <div style={{flex:'1 1 270px',minWidth:220,maxWidth:480}}>
    <div className="eyebrow" style={{fontSize:10,marginBottom:2}}>Team Geografi · pilot</div>
    <h1 style={{fontSize:17,lineHeight:1.2,margin:0}}>OSM som alternativ till GKM:s gångvägar</h1>
  </div>
  <nav className="main-view-tabs" aria-label="Huvudvy" style={{margin:0,flexShrink:0}}><button type="button" className={activeView==="overview"?"active":""} aria-current={activeView==="overview"?"page":undefined} onClick={()=>setActiveView("overview")}>Översikt</button><button type="button" className={activeView==="map"?"active":""} aria-current={activeView==="map"?"page":undefined} onClick={()=>setActiveView("map")}>Karta & granskning</button><button type="button" disabled={guestMode} title={guestMode?"Logga in för att använda granskningskön":undefined} className={activeView==="queue"?"active":""} aria-current={activeView==="queue"?"page":undefined} onClick={()=>setActiveView("queue")}>Granskningskö ({Object.keys(osmQueue).length})</button></nav>
  <div className="comparison-toggle" role="group" aria-label="Jämför gångvägar efter sträcka eller tid" style={{flexShrink:0,margin:0}}><button type="button" className={comparisonMode==='distance'?'active':''} aria-pressed={comparisonMode==='distance'} onClick={()=>setComparisonMode('distance')}>Sträcka</button><button type="button" className={comparisonMode==='time'?'active':''} aria-pressed={comparisonMode==='time'} onClick={()=>setComparisonMode('time')}>Tid</button></div>

  {(queueStorageError||reviewStorageError)&&<div role="alert" style={{flexBasis:'100%',background:'#fef3f2',color:'#912018',padding:10,borderRadius:8}}>
    {queueStorageError&&<div>Granskningskö. {queueStorageError}</div>}
    {reviewStorageError&&<div>Sträckbedömningar. {reviewStorageError}</div>}
  </div>}
</header><section className="population-overview" hidden={activeView!=="overview"}>
  <h2>Populationsöversikt</h2>
  <p className="overview-note">Vi jämför gångvägar beräknade med OpenStreetMap (OSM) och OpenTripPlanner (OTP) med befintliga gångvägar i GKM för att bedöma hur väl OSM kan ersätta dagens underlag.</p>
  <p className="overview-note" role="status">{comparisonMode==='distance'?'Jämförelseläge: Sträcka. Längdskillnader visas i analyserna längre ned.':'Jämförelseläge: Tid. Tidsskillnader visas i analyserna längre ned. Tiderna kan bygga på olika hastighetsmodeller.'}</p>
  <p>Geometrisk jämförelse mellan GKM och OTP/OSM. Samtliga riktade gånglänkar ingår.</p>
  {data && (() => {
    const {counts,total,comparable,addCounts,withAdd,withoutAdd}=populationStats(data.cases);
    const pct = (n:number,d:number) => d ? (100*n/d).toLocaleString("sv-SE",{maximumFractionDigits:1})+" %" : "–";
    const fmt = (n:number) => n.toLocaleString("sv-SE");
    const categories = [
      {key:"HIGH_GEOMETRY_AGREEMENT",label:"Hög överensstämmelse",color:"#277a61"},
      {key:"PARTIAL_GEOMETRY_AGREEMENT",label:"Delvis överensstämmelse",color:"#d6a044"},
      {key:"LOW_GEOMETRY_AGREEMENT",label:"Låg överensstämmelse",color:"#c55b52"}
    ];
    const exclusions = [
      ["NO_CURRENT_ENDPOINTS","Saknar aktuella ändpunkter"],
      ["TIME_ONLY_NO_GKM_GEOMETRY","Endast GKM-tid, ingen geometri"],
      ["NO_OSM_ROUTE","Ingen OTP-rutt"],
      ["GEOMETRY_NOT_COMPARABLE","Geometri ej jämförbar"]
    ];

    const {lengthCases,lengthValues,lengthPercentile,lengthBins,maxLengthBin}=ratioOverview(data.cases,comparisonMode,categories);
    const lengthFmt = (n:number|null) => n===null ? "–" : n.toLocaleString("sv-SE",{maximumFractionDigits:3});
    const openLengthRange = (index:number,quality:string="ALL") =>
      openOverviewSelection({length:index,quality,comparable:true,comparison:comparisonMode});
    const {municipalityStats,municipalityRows}=municipalityOverview(data.cases,municipalityMinCount,municipalitySort);
    const {stopAreaStats,stopAreaRows}=stopAreaOverview(data.cases,comparisonMode,stopAreaMinCount,stopAreaSort);
    const unknownMunicipality = municipalityStats.get("Okänd kommun");
    const openMunicipality = (number:string,quality:string="ALL") =>
      openOverviewSelection({municipality:number,quality});
    return <>
      <div className="overview-kpis">
        <button type="button" className="overview-kpi overview-clickable" onClick={()=>openOverviewSelection()}><span>Alla gånglänkar</span><strong>{fmt(total)}</strong><small>Riktade GKM-länkar</small></button>
        <button type="button" className="overview-kpi overview-clickable" onClick={()=>openOverviewSelection({comparable:true})}><span>Jämförbar geometri</span><strong>{fmt(comparable)}</strong><small>{pct(comparable,total)} av samtliga</small></button>
        <button type="button" className="overview-kpi overview-clickable" onClick={()=>openOverviewSelection({quality:"HIGH_GEOMETRY_AGREEMENT"})}><span>Hög överensstämmelse</span><strong>{pct(counts.HIGH_GEOMETRY_AGREEMENT||0,comparable)}</strong><small>Av geometriskt jämförbara</small></button>
        <button type="button" className="overview-kpi overview-clickable" onClick={()=>openOverviewSelection({quality:"LOW_GEOMETRY_AGREEMENT"})}><span>Låg överensstämmelse</span><strong>{pct(counts.LOW_GEOMETRY_AGREEMENT||0,comparable)}</strong><small>Av geometriskt jämförbara</small></button>
      </div>
      <div className="overview-panels">
        <section className="overview-panel">
          <h3>Geometrisk överensstämmelse</h3>
          <p>Andelar beräknas på de {fmt(comparable)} länkar där geometrierna kan jämföras.</p>
          <div className="overview-stacked-bar">
            {categories.map(c=><button
      type="button"
      className="overview-bar-action"
      key={c.key}
      disabled={!(counts[c.key]||0)}
      onClick={()=>openOverviewSelection({quality:c.key})}
      style={{
        width:`${100*(counts[c.key]||0)/Math.max(comparable,1)}%`,
        background:c.color
      }}
      title={`Visa ${fmt(counts[c.key]||0)} gångvägar: ${c.label}`}
      aria-label={`Visa gångvägar med ${c.label.toLowerCase()}`}
    />)}
          </div>
          {categories.map(c=><button type="button" className="overview-category-row overview-clickable" key={c.key} onClick={()=>openOverviewSelection({quality:c.key})}>
            <span className="overview-dot" style={{background:c.color}}/>
            <span>{c.label}</span><strong>{fmt(counts[c.key]||0)}</strong>
            <span>{pct(counts[c.key]||0,comparable)}</span>
          </button>)}
        </section>
        <section className="overview-panel">
          <h3>Utanför geometrisk jämförelse</h3>
          <p>{fmt(total-comparable)} länkar saknar förutsättningar för en jämförbar geometri.</p>
          {exclusions.map(([key,label])=><button type="button" className="overview-category-row overview-clickable" key={key} onClick={()=>openOverviewSelection({quality:key})}>
            <span>{label}</span><strong>{fmt(counts[key]||0)}</strong>
            <span>{pct(counts[key]||0,total)}</span>
          </button>)}
          <p className="overview-note">Att en länk inte kan jämföras innebär inte i sig att GKM-informationen är felaktig.</p>
        </section>
      </div>

      <section className="overview-panel length-analysis-panel">
        <h3>Skillnader i gångvägarnas {comparisonMode==='distance'?'längd':'gångtid'}</h3>
        <p>OTP:s beräknade {comparisonMode==='distance'?'gångvägslängd':'gångtid'} i förhållande till GKM. Analysen omfattar {fmt(lengthCases.length)} geometriskt jämförbara gångvägar med giltig {comparisonMode==='distance'?'längdkvot':'tidskvot'}.</p>
        <div className="add-summary">
          <div><span>Median, OTP/GKM</span><strong>{lengthFmt(lengthPercentile(0.5))}</strong><small>Hälften av gångvägarna ligger under detta värde</small></div>
          <div><span>90:e percentilen</span><strong>{lengthFmt(lengthPercentile(0.9))}</strong><small>90 % ligger på eller under värdet</small></div>
          <div><span>95:e percentilen</span><strong>{lengthFmt(lengthPercentile(0.95))}</strong><small>95 % ligger på eller under värdet</small></div>
        </div>
        <h4>Fördelning av {comparisonMode==='distance'?'längdskillnader':'tidsskillnader'}</h4>
        <p>Staplarna visar antal gångvägar per intervall, fördelat efter geometrisk överensstämmelse.</p>
        <div className="length-bin-chart">
          {lengthBins.map(bin=><div className="length-bin-row" key={bin.label}>
            <button type="button" className="length-bin-label length-bin-action"
              onClick={()=>openLengthRange(lengthBins.indexOf(bin))}
              title={`Visa alla ${fmt(bin.total)} gångvägar i intervallet`}>
              {bin.label}
            </button>
            <div className="length-bin-track" title={`${fmt(bin.total)} gångvägar (${pct(bin.total,lengthCases.length)})`}>
              <div className="length-bin-bar" style={{width:`${100*bin.total/maxLengthBin}%`}}>
                {bin.counts.map(category=><button
                  type="button"
                  key={category.key}
                  className="length-bin-segment"
                  disabled={!category.count}
                  onClick={()=>openLengthRange(lengthBins.indexOf(bin),category.key)}
                  style={{
                    width:bin.total?`${100*category.count/bin.total}%`:"0%",
                    background:category.color
                  }}
                  title={`Visa ${fmt(category.count)} gångvägar: ${bin.label}, ${category.label}`}
                  aria-label={`Visa ${fmt(category.count)} gångvägar: ${bin.label}, ${category.label}`}
                />)}
              </div>
            </div>
            <strong className="length-bin-count">{fmt(bin.total)}</strong>
            <span className="length-bin-percent">{pct(bin.total,lengthCases.length)}</span>
          </div>)}
        </div>
        <div className="add-agreement-percentages">
          {categories.map(category=><span key={category.key}>
            <span className="overview-dot" style={{background:category.color,display:"inline-block",marginRight:6}}/>
            {category.label}
          </span>)}
        </div>
        <p className="overview-note">{comparisonMode==='distance'?'Längdkvot 1 innebär samma längd. Ett värde över 1 innebär att OTP:s väg är längre än GKM:s. Längdlikhet innebär inte nödvändigtvis att gångvägarna följer samma sträckning.':'Tidskvot 1 innebär samma gångtid. Ett värde över 1 innebär att OTP:s gångtid är längre än GKM:s. Källornas hastighetsmodeller kan skilja sig, så tidsavvikelser visar inte i sig fel i gångvägsnätet.'} Intervallen är beskrivande och utgör inte acceptanskriterier.</p>
      </section>
      <section className="overview-panel add-analysis-panel">
        <h3>ADD-förbindelser i GKM:s gångvägar</h3>
        <p>ADD visar om den analyserade GKM-gångvägen innehåller minst en kompletterande ADD-förbindelse. Det är inte ett mått på OSM:s kvalitet.</p>
        <div className="add-summary">
          <button type="button" className="add-summary-action" onClick={()=>openOverviewSelection({add:"yes"})}><span>Innehåller ADD</span><strong>{fmt(addCounts.yes)}</strong><small>{pct(addCounts.yes,total)} av alla gångvägar</small></button>
          <button type="button" className="add-summary-action" onClick={()=>openOverviewSelection({add:"no"})}><span>Innehåller inte ADD</span><strong>{fmt(addCounts.no)}</strong><small>{pct(addCounts.no,total)} av alla gångvägar</small></button>
          <button type="button" className="add-summary-action" onClick={()=>openOverviewSelection({add:"unknown"})}><span>Okänd ADD-status</span><strong>{fmt(addCounts.unknown)}</strong><small>{pct(addCounts.unknown,total)} av alla gångvägar</small></button>
        </div>
        <h4>Geometrisk överensstämmelse med respektive utan ADD</h4>
        <p>Andelarna nedan beräknas endast på geometriskt jämförbara gångvägar med känd ADD-status.</p>
        {([
          ["Innehåller ADD",withAdd],
          ["Innehåller inte ADD",withoutAdd]
        ] as const).map(([label,row])=><div className="add-agreement-row" key={label}>
          <div className="add-agreement-heading"><strong>{label}</strong><span>{fmt(row.total)} jämförbara</span></div>
          <div className="overview-stacked-bar">
            {categories.map(category=>{
              const count=category.key==="HIGH_GEOMETRY_AGREEMENT"?row.high:
                category.key==="PARTIAL_GEOMETRY_AGREEMENT"?row.partial:row.low;
              return <button type="button"
                key={category.key}
                className="overview-bar-action"
                disabled={!count}
                onClick={()=>openOverviewSelection({
                  add:label==="Innehåller ADD"?"yes":"no",
                  quality:category.key
                })}
                style={{width:row.total?`${100*count/row.total}%`:"0%",background:category.color}}
                title={`Visa ${fmt(count)} gångvägar: ${label}, ${category.label}`}
                aria-label={`Visa ${label}, ${category.label}`}/>;
            })}
          </div>
          <div className="add-agreement-percentages">
            <span>Hög: {pct(row.high,row.total)}</span>
            <span>Delvis: {pct(row.partial,row.total)}</span>
            <span>Låg: {pct(row.low,row.total)}</span>
          </div>
        </div>)}
        <p className="overview-note">Skillnader mellan grupperna kan påverkas av exempelvis kommun, gångvägarnas egenskaper och OSM:s nätstruktur. ADD-förekomst visar inte i sig orsaken till en avvikelse.</p>
      </section>
      <section className="overview-panel municipality-panel">
        <h3>OSM:s geometriska överensstämmelse med GKM per kommun</h3>
        <p>Andelarna för hög, delvis och låg överensstämmelse beräknas endast på geometriskt jämförbara länkar inom respektive kommun.</p>
        <div className="municipality-controls">
          <label>Minst antal jämförbara länkar
            <select value={municipalityMinCount} onChange={e=>setMunicipalityMinCount(Number(e.target.value))}>
              <option value={0}>Alla kommuner</option>
              <option value={30}>30</option>
              <option value={100}>100</option>
              <option value={300}>300</option>
              <option value={500}>500</option>
            </select>
          </label>
          <label>Sortera efter
            <select value={municipalitySort} onChange={e=>setMunicipalitySort(e.target.value as typeof municipalitySort)}>
              <option value="low">Högst andel låg överensstämmelse</option>
              <option value="high">Högst andel hög överensstämmelse</option>
              <option value="partial">Högst andel delvis överensstämmelse</option>
              <option value="total">Flest gånglänkar</option>
              <option value="add">Högst ADD-andel</option>
              <option value="addUnknown">Högst andel okänd ADD-status</option>
              <option value="name">Kommunnamn</option>
            </select>
          </label>
        </div>
        <p>Visar {municipalityRows.length} av {municipalityStats.size-(unknownMunicipality?1:0)} kommuner.</p>
        <p className="overview-note">ADD-andel och okänd ADD-status beräknas på samtliga analyserade gångvägar. Jämförelsen med/utan ADD omfattarendast geometriskt jämförbara gångvägar. Grupper med färre än 30 jämförbara markeras med †.</p>
        <div className="municipality-table-wrap">
          <table className="municipality-table">
            <thead><tr>
              <th>Kommun</th><th>Alla länkar</th><th>Jämförbara</th>
              <th>Andel jämförbara</th><th>Hög</th><th>Delvis</th><th>Låg</th><th>ADD-andel</th><th>Okänd ADD-status</th><th>Låg med ADD</th><th>Låg utan ADD</th><th title="Skillnad i procentenheter: andel låg geometrisk överensstämmelse med ADD minus andel utan ADD">Skillnad (pe)</th>
            </tr></thead>
            <tbody>
              {municipalityRows.map(r=><tr key={r.name}>
                <td><button type="button" className="municipality-link"
                  onClick={()=>openMunicipality(r.number)}>{r.name}</button></td>
                <td>{fmt(r.total)}</td>
                <td><button type="button" className="municipality-link" onClick={()=>openOverviewSelection({municipality:r.number,comparable:true})}>{fmt(r.comparable)}</button></td>
                <td><button type="button" className="municipality-link" onClick={()=>openOverviewSelection({municipality:r.number,comparable:true})}>{pct(r.comparable,r.total)}</button></td>
                <td><button type="button" className="municipality-link" onClick={()=>openMunicipality(r.number,"HIGH_GEOMETRY_AGREEMENT")}>{pct(r.high,r.comparable)}</button></td>
                <td><button type="button" className="municipality-link" onClick={()=>openMunicipality(r.number,"PARTIAL_GEOMETRY_AGREEMENT")}>{pct(r.partial,r.comparable)}</button></td>
                <td><button type="button" className="municipality-link municipality-low" onClick={()=>openMunicipality(r.number,"LOW_GEOMETRY_AGREEMENT")}>{pct(r.low,r.comparable)}</button></td>
                <td title={`${fmt(r.addYes)} av ${fmt(r.total)} gångvägar innehåller ADD`}><button type="button" className="municipality-link" onClick={()=>openOverviewSelection({municipality:r.number,add:"yes"})}>{pct(r.addYes,r.total)}</button></td>
                <td title={`${fmt(r.addUnknown)} av ${fmt(r.total)} gångvägar har okänd ADD-status`}><button type="button" className="municipality-link" onClick={()=>openOverviewSelection({municipality:r.number,add:"unknown"})}>{pct(r.addUnknown,r.total)}</button></td>
                <td title={`${fmt(r.addLow)} av ${fmt(r.addComparable)} jämförbara gångvägar med ADD har låg överensstämmelse`}>
                  <button type="button" className="municipality-link" onClick={()=>openOverviewSelection({municipality:r.number,add:"yes",quality:"LOW_GEOMETRY_AGREEMENT"})}>{pct(r.addLow,r.addComparable)} ({fmt(r.addComparable)}){r.addComparable<30?" †":""}</button>
                </td>
                <td title={`${fmt(r.noAddLow)} av ${fmt(r.noAddComparable)} jämförbara gångvägar utan ADD har låg överensstämmelse`}>
                  <button type="button" className="municipality-link" onClick={()=>openOverviewSelection({municipality:r.number,add:"no",quality:"LOW_GEOMETRY_AGREEMENT"})}>{pct(r.noAddLow,r.noAddComparable)} ({fmt(r.noAddComparable)}){r.noAddComparable<30?" †":""}</button>
                </td>
                <td title="Skillnad i procentenheter: med ADD minus utan ADD">
                  {r.addComparable&&r.noAddComparable
                    ? `${(100*(r.addLow/r.addComparable-r.noAddLow/r.noAddComparable)).toLocaleString("sv-SE",{maximumFractionDigits:1,signDisplay:"always"})} pe${Math.min(r.addComparable,r.noAddComparable)<30?" †":""}`
                    : "–"}
                </td>
              </tr>)}
            </tbody>
          </table>
        </div>
        <p className="overview-note">
          <strong>Så tolkar du tabellen:</strong> Skillnad (pe) anger skillnaden
          i procentenheter mellan andelen gångvägar med låg geometrisk
          överensstämmelse med ADD och motsvarande andel utan ADD.
          Ett positivt värde innebär att andelen är högre med ADD.
          <strong> †</strong> markerar att underlaget omfattar färre än
          30 jämförbara gångvägar i minst en berörd grupp.
          Skillnaderna visar samband, inte orsakssamband.
        </p>
        {unknownMunicipality && <p className="overview-note">
          {fmt(unknownMunicipality.total)} länkar saknar kommun och ingår i populationsstatistiken men inte i kommunrankningen.
        </p>}
       </section>
       <section className="overview-panel municipality-panel">
          <h3>Skillnader i {comparisonMode==='distance'?'gångvägslängd':'gångtid'} per hållplatsområde</h3>
          <p>Riktade gångrelationer per berört hållplatsområde. En relation mellan två områden ingår i båda områdenas statistik. {comparisonMode==='distance'?'Längdavvikelser (OTP över 10 % längre eller minst 25 % kortare)':'Tidsavvikelser (OTP över 10 % långsammare eller minst 25 % snabbare)'} är kandidater för granskning, inte verifierade fel.</p>
          {comparisonMode==='time'&&<p className="overview-note">Gångtiderna kan bygga på olika hastighetsmodeller. Tidsavvikelser är därför inte i sig belägg för brister i gångvägsnätet.</p>}

         <div className="municipality-controls">
           <label>Minst antal relationer
             <select value={stopAreaMinCount} onChange={e=>setStopAreaMinCount(Number(e.target.value))}>
               <option value={0}>Alla områden</option><option value={30}>30</option><option value={100}>100</option><option value={300}>300</option><option value={500}>500</option>
             </select>
           </label>
           <label>Sortera efter
             <select value={stopAreaSort} onChange={e=>setStopAreaSort(e.target.value as typeof stopAreaSort)}>
               <option value="deviations">Flest {comparisonMode==='distance'?'längd':'tids'}avvikelser</option><option value="share">Högst andel {comparisonMode==='distance'?'längd':'tids'}avvikelser</option><option value="total">Flest gångrelationer</option><option value="name">Områdesnamn</option>
             </select>
           </label>
         </div>
         <p>Visar {fmt(stopAreaRows.length)} av {fmt(stopAreaStats.size)} hållplatsområden.</p>
         <div className="municipality-table-wrap">
           <table className="municipality-table">
             <thead><tr><th>Hållplatsområde</th><th>Kommun i analysunderlaget</th><th>Gångrelationer</th><th>{comparisonMode==='distance'?'Längdavvikelser':'Tidsavvikelser'}</th><th>Andel avvikelser</th></tr></thead>
             <tbody>{stopAreaRows.map(r=><tr key={r.gid}>
               <td><button type="button" className="municipality-link" title={r.gid} onClick={()=>openOverviewSelection({stopArea:r.gid,comparison:comparisonMode})}>{r.name??r.gid}</button>{!r.name&&<small> (namn saknas)</small>}</td>
               <td>{[...r.municipalities].sort((a,b)=>a.localeCompare(b,'sv')).join(', ')||'Okänd kommun'}</td>
               <td><button type="button" className="municipality-link" onClick={()=>openOverviewSelection({stopArea:r.gid,comparison:comparisonMode})}>{fmt(r.total)}</button></td>
               <td><button type="button" className="municipality-link" disabled={!r.deviations} onClick={()=>openOverviewSelection({stopArea:r.gid,deviationsOnly:true,comparison:comparisonMode})}>{fmt(r.deviations)}</button></td>
               <td><button type="button" className="municipality-link" disabled={!r.deviations} onClick={()=>openOverviewSelection({stopArea:r.gid,deviationsOnly:true,comparison:comparisonMode})}>{pct(r.deviations,r.total)}</button></td>
             </tr>)}</tbody>
           </table>
         </div>
         <p className="overview-note">De 54 områden som saknar namn visas med GID. Avvikelseandelen baseras på samtliga relationer i respektive område, även sådana som inte är jämförbara. Kommunuppgifterna är hämtade från befintlig berikning och kan vara ofullständiga.</p>
       </section>
    </>;
  })()}
</section><div className="map-view-container" hidden={activeView!=="map"}><main className={reviewPanelOpen?"":"review-collapsed"}><aside className="sidebar"><div className="route-list-section"><div role="group" aria-label="Analysvy" style={{display:'flex',gap:6,marginBottom:12}}><button type="button" aria-pressed={sidebarPerspective==='routes'} onClick={()=>setSidebarPerspective('routes')} style={{flex:1,fontWeight:sidebarPerspective==='routes'?700:400}}>Sträckor</button><button type="button" aria-pressed={sidebarPerspective==='areas'} onClick={()=>setSidebarPerspective('areas')} style={{flex:1,fontWeight:sidebarPerspective==='areas'?700:400}}>Områden</button></div>{sidebarPerspective==='areas'?<><h2>Hållplatsområden ({areaOptions.length.toLocaleString('sv-SE')})</h2><input className="case-search" type="search" aria-label="Sök hållplatsområde" placeholder="Sök områdesnamn eller GID…" value={areaQuery} onChange={e=>setAreaQuery(e.target.value)}/><details className="sidebar-filters"><summary>Filter och urval</summary><div className="sidebar-filter-content"><label><input type="checkbox" checked={areaDeviationOnly} onChange={e=>setAreaDeviationOnly(e.target.checked)}/> Endast områden med avvikande sträckor</label><label>Kvalitetskategori <select value={qualityFilter} onChange={e=>setQualityFilter(e.target.value)}><option value="ALL">Alla</option>{qualityOptions.map(o=><option key={o.value} value={o.value}>{o.label}</option>)}</select></label><button type="button" onClick={()=>{setAreaQuery('');setAreaDeviationOnly(false);setQualityFilter('ALL');}}>Rensa områdesfilter</button></div></details><p className="hint">Välj område för att visa GKM- och OTP-ruttningar tillsammans.</p><label>Hållplatsområde <select value={stopAreaSelected} onChange={e=>{setStopAreaSelected(e.target.value);setVisibleLimit(150);}}><option value="">Välj område</option>{areaOptions.map(a=><option key={a.gid} value={a.gid}>{a.name??a.gid} ({a.gid}), {a.cases.length} sträckor</option>)}</select></label>{stopAreaSelected&&<><p>{(data?.cases??[]).filter(c=>c.stop_areas?.some(a=>a.gid===stopAreaSelected)).length} förbindelser kopplade till området.</p><button type="button" onClick={()=>{setSidebarPerspective('routes');setCaseQuery('');}}>Visa områdets sträckor</button></>}</>:<><h2>Sträckor ({cases.length.toLocaleString("sv-SE")})</h2>
{stopAreaSelected&&<label>Hållplatsläge <select value={activeStopPoint} onChange={e=>{setStopPointFilter(e.target.value?{area:stopAreaSelected,id:e.target.value}:null);setVisibleLimit(150);}}><option value="">Alla hållplatslägen</option>{stopOptions.map(id=><option key={id} value={id}>{stopLabels.get(id)?`${stopLabels.get(id)} (${id})`:id}</option>)}</select></label>}<input className="case-search" type="search" aria-label="Sök sträcka" placeholder="Sök GID, case-ID eller kandidat-ID…" value={caseQuery} onChange={e=>{setCaseQuery(e.target.value);setVisibleLimit(150);}}/><details className="sidebar-filters">
  <summary>Filter och urval
    {activeFilterCount>0&&<span className="active-filter-count">({activeFilterCount})</span>}
  </summary>
  <div className="sidebar-filter-content">
    {activeFilterCount>0&&
      <div className="filter-active-list">
        <div className="filter-active-heading">
          <strong>Aktiva filter</strong>
          <button type="button" onClick={clearAllFilters}>Rensa alla</button>
        </div>
        <div className="filter-active-tags">
          {qualityFilter!=="ALL"&&
            <button type="button" onClick={()=>setQualityFilter("ALL")}
              title="Ta bort kvalitetsfilter">
              {qualityOptions.find(o=>o.value===qualityFilter)?.label??qualityFilter} ×
            </button>}
          {comparableOnly&&![
            "HIGH_GEOMETRY_AGREEMENT",
            "PARTIAL_GEOMETRY_AGREEMENT",
            "LOW_GEOMETRY_AGREEMENT"
          ].includes(qualityFilter)&&
            <button type="button" onClick={()=>setComparableOnly(false)}>
              Jämförbar geometri ×
            </button>}
          {addFilter!=="all"&&
            <button type="button" onClick={()=>setAddFilter("all")}>
              ADD: {addFilter==="yes"?"Ja":addFilter==="no"?"Nej":"Okänd"} ×
            </button>}
          {stopAreaSelected&&<button type="button" onClick={()=>setStopAreaSelected("")}>Hållplatsområde: {stopAreaSelected} ×</button>}
           {deviationsOnly&&<button type="button" onClick={()=>setDeviationsOnly(false)}>Endast {comparisonMode==='distance'?'längdavvikelser':'tidsavvikelser'} ×</button>}
           {municipalitiesSelected.length>0&&
            <button type="button" onClick={()=>setMunicipalitiesSelected([])}>
              Kommuner ({municipalitiesSelected.length}) ×
            </button>}
          {lengthRange!==null&&
            <button type="button" onClick={()=>setLengthRange(null)}>
              Kvot ({comparisonMode==='distance'?'sträcka':'tid'}): {comparisonMode==='distance'?lengthRanges[lengthRange].label:lengthRanges[lengthRange].label.replace('kortare','snabbare').replace('längre','långsammare').replace('längd','tid').replace('lång','långsam')} ×
            </button>}
          {filter!=="ALL"&&
            <button type="button" onClick={()=>setFilter("ALL")}>
              {categoryLabel(filter)} ×
            </button>}
          {clusterId&&
            <button type="button" onClick={()=>{setClusterId("");setShowClusterAll(false);}}>
              Kluster: {clusterId} ×
            </button>}
          {caseQuery.trim()&&
            <button type="button" onClick={()=>setCaseQuery("")}>
              Sökning: {caseQuery.trim()} ×
            </button>}
        </div>
        <small>{cases.length.toLocaleString("sv-SE")} matchande sträckor</small>
      </div>}
<div style={{display:"flex",alignItems:"center",gap:6}}><label htmlFor="cluster-select">Granskningskluster</label><ClusterHelp/></div>
{clusters.length>0&&<p style={{fontSize:12,lineHeight:1.4,margin:"4px 0"}}>{clusters.length.toLocaleString('sv-SE')} kluster omfattar {clusters.reduce((sum,c)=>sum+c.directed_cases,0).toLocaleString('sv-SE')} riktade gånglänkar.</p>}

<select id="cluster-select" value={clusterId} disabled={!clusters.length} onChange={e=>{setClusterId(e.target.value);setFilter('ALL');setAddFilter('all');setMunicipalitiesSelected([]);setStopAreaSelected('');setDeviationsOnly(false);setVisibleLimit(150);const first=clusters.find(c=>c.cluster_id===e.target.value)?.case_ids[0];if(first)setSelected(first);}}><option value="">Alla gånglänkar</option>{clusters.map(c=><option key={c.cluster_id} value={c.cluster_id}>{c.cluster_id} · {c.directed_cases} fall · {c.add_cases} ADD · max {c.max_saved_m} m</option>)}</select>
{clusterId&&<label><input type="checkbox" checked={showClusterAll} onChange={e=>setShowClusterAll(e.target.checked)}/> Visa hela klustret på kartan</label>}{!clusters.length&&<p className="hint">Klusterfil saknas. Kör analysskriptet för kluster igen.</p>}<label htmlFor="add-filter">ADD-länk i GKM-sträckan</label><select id="add-filter" value={addFilter} disabled={!hasAddData} onChange={e=>setAddFilter(e.target.value as "all"|"yes"|"no")}><option value="all">Alla</option><option value="yes">Ja</option><option value="no">Nej</option><option value="unknown">Okänd, GKM-geometri saknas</option></select>{!hasAddData&&<p className="hint">ADD-klassning saknas i exporten. Filtret aktiveras när underlaget kompletterats.</p>}<label htmlFor="municipality-search">Kommuner {municipalitiesSelected.length?(`(${municipalitiesSelected.length} valda)`):'(alla)'}</label><input id="municipality-search" type="search" placeholder="Sök kommun…" value={municipalityQuery} onChange={e=>setMunicipalityQuery(e.target.value)}/><div className="municipality-actions"><button type="button" onClick={()=>setMunicipalitiesSelected([])}>Alla kommuner</button><button type="button" onClick={()=>setMunicipalitiesSelected(municipalities.filter(([,name])=>name.toLocaleLowerCase('sv').includes(municipalityQuery.toLocaleLowerCase('sv'))).map(([number])=>number))}>Välj visade</button></div><div className="municipality-options" role="group" aria-label="Välj kommuner">{municipalities.filter(([,name])=>name.toLocaleLowerCase('sv').includes(municipalityQuery.toLocaleLowerCase('sv'))).map(([number,name])=><label key={number}><input type="checkbox" checked={municipalitiesSelected.includes(number)} onChange={e=>setMunicipalitiesSelected(prev=>e.target.checked?[...prev,number]:prev.filter(x=>x!==number))}/>{name} ({municipalityCounts[number]??0})</label>)}{(!municipalityQuery||'okänd kommun'.includes(municipalityQuery.toLocaleLowerCase('sv')))&&<label><input type="checkbox" checked={municipalitiesSelected.includes('UNKNOWN')} onChange={e=>setMunicipalitiesSelected(prev=>e.target.checked?[...prev,'UNKNOWN']:prev.filter(x=>x!=='UNKNOWN'))}/>Okänd kommun ({municipalityCounts.UNKNOWN??0})</label>}</div><label><input type="checkbox" checked={comparableOnly}
      onChange={e=>{setComparableOnly(e.target.checked);setVisibleLimit(150);}}/>
      Endast geometriskt jämförbara</label>
    <label htmlFor="length-range-filter">Längdkvot OTP/GKM</label>
    <select id="length-range-filter" value={lengthRange===null?"all":String(lengthRange)}
      onChange={e=>{setLengthRange(e.target.value==="all"?null:Number(e.target.value));setVisibleLimit(150);}}>
      <option value="all">Alla längdintervall</option>
      {lengthRanges.map((range,index)=><option key={index} value={index}>{range.label}</option>)}
    </select>
    {lengthRange!==null&&<p className="hint">
      Aktivt längdurval: {lengthRanges[lengthRange].label}.
      <button type="button" onClick={()=>{setLengthRange(null);setVisibleLimit(150);}}> Rensa längdurval</button>
    </p>}
    <label htmlFor="quality-filter">Geometrisk överensstämmelse GKM–OTP</label><select id="quality-filter" value={qualityFilter} onChange={e=>{setQualityFilter(e.target.value);setVisibleLimit(150);}}>{qualityOptions.map(option=><option key={option.value} value={option.value}>{option.label}</option>)}</select><p className="hint">Låg överensstämmelse betyder att OTP:s vägval skiljer sig från GKM, inte att GKM är fel.</p><label htmlFor="severity">Visa fall</label><select id="severity" value={filter} onChange={e=>{const value=e.target.value;setFilter(value);setVisibleLimit(150);const first=data?.cases.find(c=>municipalityMatches(c)&&addMatches(c)&&(value==="ALL"||classifyCase(c)===value));setSelected(first?.case_id??"");}}>{categoryOptions.map(option=><option key={option.value} value={option.value}>{categoryLabel(option.value)} ({counts[option.value]??0})</option>)}</select><div className="filter-counts">{categoryOptions.map(option=><button key={option.value} type="button" className={"filter-count "+(filter===option.value?"active":"")} onClick={()=>{setFilter(option.value);setVisibleLimit(150);const first=data?.cases.find(c=>municipalityMatches(c)&&addMatches(c)&&(option.value==="ALL"||classifyCase(c)===option.value));setSelected(first?.case_id??"");}}><span>{categoryLabel(option.value)}</span><strong>{(counts[option.value]??0).toLocaleString("sv-SE")}</strong></button>)}</div></div></details><div className="case-list">{!data?.category_counts&&<p className="hint">Visar endast granskningsurvalet. Kör exporten för alla gånglänkar för korrekta totaler.</p>}{cases.slice(0,visibleLimit).map(c=><div key={c.case_id} className={'case '+(c.case_id===selected?'active':'')}><div className="case-select" role="button" tabIndex={0} onClick={()=>selectReviewCase(c.case_id)} onKeyDown={e=>{if(e.target===e.currentTarget&&(e.key==="Enter"||e.key===" ")){e.preventDefault();selectReviewCase(c.case_id);}}}>{(stopLabels.has(c.start_gid)||stopLabels.has(c.end_gid))&&<strong>{`${stopLabels.get(c.start_gid)||'?'} → ${stopLabels.get(c.end_gid)||'?'}`}</strong>}<span className="case-endpoint-row"><span className="case-endpoint-value" title={String(c.start_gid)}>{c.start_gid}</span><button type="button" className="case-copy-icon" title={`Kopiera Start-GID: ${c.start_gid}`} aria-label={`Kopiera Start-GID: ${c.start_gid}`} onClick={async(e)=>{e.stopPropagation();try{await navigator.clipboard.writeText(String(c.start_gid));setCopiedId(`${c.case_id}:Start-GID`);}catch{window.prompt("Kopiera ID:",String(c.start_gid));}}}>{copiedId===`${c.case_id}:Start-GID`?"✓":"⧉"}</button><span className="case-arrow">→</span><span className="case-endpoint-value" title={String(c.end_gid)}>{c.end_gid}</span><button type="button" className="case-copy-icon" title={`Kopiera Slut-GID: ${c.end_gid}`} aria-label={`Kopiera Slut-GID: ${c.end_gid}`} onClick={async(e)=>{e.stopPropagation();try{await navigator.clipboard.writeText(String(c.end_gid));setCopiedId(`${c.case_id}:Slut-GID`);}catch{window.prompt("Kopiera ID:",String(c.end_gid));}}}>{copiedId===`${c.case_id}:Slut-GID`?"✓":"⧉"}</button></span>{reviews[c.case_id]?.decision==='NO_OSM_ACTION' && <span className="done">Ingen OSM-åtgärd</span>}<span className="case-municipality">{c.municipalities?.map(m=>m.name).join(", ")||"Okänd kommun"}</span><span className="case-quality">{qualityLabel(c.quality_category)}</span><span className="case-distances">GKM {metricFor(c,comparisonMode==="distance"?"gkm_distance_m":"duration_seconds")?.toLocaleString("sv-SE",{maximumFractionDigits:1})??"–"} {comparisonMode==="distance"?"m":"s"} · OTP {metricFor(c,comparisonMode==="distance"?"otp_distance_m":"otp_duration_s")?.toLocaleString("sv-SE",{maximumFractionDigits:1})??"–"} {comparisonMode==="distance"?"m":"s"}</span><span className="case-comparison">{comparisonFor(c)}</span><span className="case-id-row"><small className="case-id" title={c.case_id}>{c.case_id}</small><button type="button" className="case-copy-icon" title={`Kopiera Case-ID: ${c.case_id}`} aria-label={`Kopiera Case-ID: ${c.case_id}`} onClick={async(e)=>{e.stopPropagation();try{await navigator.clipboard.writeText(String(c.case_id));setCopiedId(`${c.case_id}:Case-ID`);}catch{window.prompt("Kopiera ID:",String(c.case_id));}}}>{copiedId===`${c.case_id}:Case-ID`?"✓":"⧉"}</button></span>{(()=>{const entries=Object.values(osmQueue).filter(e=>e.caseId===c.case_id);const latest=entries.sort((a,b)=>b.updatedAt.localeCompare(a.updatedAt))[0];return latest?<span className="done">{latest.status==='approved'?'Godkänd':latest.status==='rejected'?'Avvisad':'Påbörjad'}</span>:null;})()}</div></div>)}{cases.length>visibleLimit&&<button className="case" onClick={()=>setVisibleLimit(n=>n+150)}>Visa fler ({(cases.length-visibleLimit).toLocaleString("sv-SE")} återstår)</button>}</div></>}</div></aside><section className="map-panel"><details className="map-layers" style={{background:"#ffffff",border:"1px solid #d1d5db",borderRadius:8,boxShadow:"0 4px 16px rgba(0,0,0,0.14)",maxHeight:"75vh",overflowY:"auto",boxSizing:"border-box"}}><summary>Kartlager</summary><div style={{padding:"12px 14px"}}><div className="map-toolbar"><label className="basemap-label">Bakgrundskarta <select aria-label="Bakgrundskarta" value={baseMap} onChange={e=>setBaseMap(e.target.value as "osm"|"aerial"|"lm-topo"|"lm-topo-muted"|"lm-ortho16"|"lm-ortho16-text"|"lm-ortho25")}><option value="osm">OpenStreetMap</option><option value="aerial">Flygfoto (Esri)</option><option value="lm-topo">Topografisk karta (LM), färg</option><option value="lm-topo-muted">Topografisk karta (LM), nedtonad</option><option value="lm-ortho16">Ortofoto (LM), 0,16 m</option><option value="lm-ortho16-text">Ortofoto (LM), 0,16 m med ortsnamn</option><option value="lm-ortho25">Ortofoto (LM), 0,25 m</option></select></label><label><input type="checkbox" checked={showGkm} onChange={e=>setShowGkm(e.target.checked)}/> <span className="legend blue"/> GKM</label><label><input type="checkbox" checked={showOtp} onChange={e=>setShowOtp(e.target.checked)}/> <span className="legend orange"/> OTP</label><label><input type="checkbox" checked={showAdd} disabled={!data?.add} onChange={e=>setShowAdd(e.target.checked)}/> <span aria-hidden="true" style={{display:'inline-flex',flexDirection:'column',justifyContent:'center',gap:3,width:22,flexShrink:0}}>
  {addGeometryMode!=='source'&&<span data-testid="add-legend-overlap" style={{width:22,height:0,borderTop:'5px solid '+mapColors.addOverlap}}/>}
  {addGeometryMode!=='overlap'&&<span data-testid="add-legend-source" style={{width:22,height:0,borderTop:'3px dashed '+mapColors.addSource}}/>}
</span> ADD</label><select aria-label="ADD-geometri" value={addGeometryMode} disabled={!data?.add||!showAdd} onChange={e=>setAddGeometryMode(e.target.value as "overlap"|"source"|"both")}><option value="overlap">Matchad ADD-del</option><option value="source">Hela ADD-objekt</option><option value="both">Båda ADD-geometrierna</option></select><label><input type="checkbox" checked={showOsmNodes||editingOsmAnchors} disabled={editingOsmAnchors} onChange={e=>setShowOsmNodes(e.target.checked)}/> <span style={{display:'inline-block',width:9,height:9,borderRadius:'50%',background:'#fff',border:'1.5px solid #475569'}}/> OSM-noder</label><label><input type="checkbox" checked={showPoints} onChange={e=>setShowPoints(e.target.checked)}/> <span className="legend point" style={sidebarPerspective==='areas'?{background:mapColors.areaStop,borderColor:mapColors.areaStop}:undefined}/> Hållplatslägen</label><label><input type="checkbox" checked={showDivergences} onChange={e=>setShowDivergences(e.target.checked)}/> <span className="legend" style={{background:'#7c3aed',borderColor:'#7c3aed'}}/> Avvikelsekandidater</label></div><div style={{borderTop:'1px solid #ddd',marginTop:10,paddingTop:10,fontSize:12}}><strong>Teckenförklaring, analys och OSM-förslag</strong><p style={{margin:"6px 0"}}>Hållplatslägen visas med officiell beteckning, eller utan text om beteckning saknas.</p>{sidebarPerspective!=='areas'&&<div style={{display:"flex",alignItems:"center",gap:8,margin:"6px 0"}}><span style={{display:"inline-block",width:18,height:18,border:"2px dashed #334155",borderRadius:"50%",flexShrink:0}}/><span>Ändpunkt enligt GKM, inte aktuell hållplatsposition</span></div>}<div style={{display:'grid',gridTemplateColumns:'22px 1fr',gap:'6px 8px',alignItems:'center',marginTop:8}}>
{sidebarPerspective==='areas'?<><span style={{background:mapColors.areaStop,color:'#fff',borderRadius:'50%',textAlign:'center',fontWeight:700}}>A</span><span>Officiell hållplatslägesbeteckning</span></>:<><span style={{background:'#15803d',color:'#fff',borderRadius:'50%',textAlign:'center',fontWeight:700}}>I</span><span>Ingång i analysunderlaget</span>
<span style={{background:'#b91c1c',color:'#fff',borderRadius:'50%',textAlign:'center',fontWeight:700}}>U</span><span>Utgång i analysunderlaget</span>
<span style={{background:'#6d28d9',color:'#fff',borderRadius:'50%',textAlign:'center',fontWeight:700}}>K</span><span>Centrum i analysunderlaget</span>
<span style={{height:0,borderTop:'5px solid #e11d48'}}/><span>Vald avvikelsekandidat (rödrosa)</span>
<span style={{height:0,borderTop:'5px solid #a855f7'}}/><span>Övrig avvikelsekandidat (lila)</span></>}
<span style={{height:0,borderTop:'5px solid #16a34a'}}/><span>Möjlig saknad OSM-sträcka från GKM (grön)</span>
<span style={{height:0,borderTop:'3px dashed #f59e0b'}}/><span>Föreslagen OSM-anslutning (orange streckad)</span>
{[['#027a48','Anslutning till befintlig OSM-nod'],['#f59e0b','Ny anslutningsnod på OSM-väg'],['#b91c1c','Anslutning saknar väg']].map(([color,label])=><Fragment key={label}><span style={{width:14,height:14,borderRadius:'50%',background:color,border:'2px solid white',boxShadow:'0 0 0 1px '+color,justifySelf:'center'}}/><span>{label}</span></Fragment>)}<span style={{width:8,height:8,borderRadius:'50%',background:'white',border:'1.5px solid #475569',justifySelf:'center'}}/><span>Befintlig OSM-nod</span>
<span style={{height:0,borderTop:'4px dashed #0891b2'}}/><span>Förslag med anslutningar (blågrön streckad)</span>
<span style={{height:0,borderTop:'6px dashed '+mapColors.draft,boxShadow:'0 -2px 0 white, 0 2px 0 white'}}/><span>Redigerbart OSM-utkast (rödrosa streckad, vit kontur)</span>
<span style={{height:0,borderTop:'5px solid '+mapColors.addOverlap}}/><span>Matchad ADD-geometri</span>
<span style={{height:0,borderTop:'3px dashed '+mapColors.addSource}}/><span>Ursprunglig ADD-geometri</span>
{sidebarPerspective==='areas'&&<><span style={{height:0,borderTop:'5px solid '+mapColors.corridor}}/><span>Representativ områdeskorridor</span>
<span style={{height:0,borderTop:'5px solid '+mapColors.selectedCorridor,boxShadow:'0 -2px 0 '+mapColors.selectionOutline+', 0 2px 0 '+mapColors.selectionOutline}}/><span>Vald områdeskorridor</span>
<span style={{height:0,borderTop:'5px solid '+mapColors.secondaryCorridor}}/><span>Sekundär korridor vid sammanslagning</span>
<span style={{height:0,borderTop:'5px dashed '+mapColors.mergePreview}}/><span>Förhandsvisning av sammanslagning</span></>}
</div><p className="hint">Färgerna beskriver analys och förslag, inte godkända OSM-ändringar.</p></div></div></details><div ref={mapNode} className="map" onContextMenu={event=>{
  const map=mapRef.current;if(!map)return;
  event.preventDefault();
  const coordinate=map.getEventCoordinate(event.nativeEvent);
  if(!coordinate)return;
  const [lon,lat]=toLonLat(coordinate,map.getView().getProjection());
  if(!Number.isFinite(lat)||!Number.isFinite(lon))return;
  setStreetMenu({x:Math.max(8,Math.min(event.clientX,window.innerWidth-268)),y:Math.max(8,Math.min(event.clientY,window.innerHeight-64)),href:`https://www.google.com/maps/@?api=1&map_action=pano&viewpoint=${lat.toFixed(7)}%2C${lon.toFixed(7)}`});
}}/>{streetMenu&&createPortal(<div data-street-menu style={{position:'fixed',left:streetMenu.x,top:streetMenu.y,zIndex:2000,background:'#fff',border:'1px solid #d1d5db',borderRadius:8,padding:12,boxShadow:'0 4px 16px rgba(0,0,0,.2)',maxWidth:'calc(100vw - 16px)'}}><a href={streetMenu.href} target="_blank" rel="noopener noreferrer" onClick={()=>setStreetMenu(null)} style={{color:'#175cd3',fontSize:14}}>Öppna i Google Street View</a></div>,document.body)}<div ref={popupNode} className="point-popup">{pointInfo&&<><strong>{pointInfo.role}</strong>{pointInfo.gkmEndpoint?<small>Linjeände i GKM:s geometri, inte en verifierad aktuell hållplatsposition.</small>:<><div>StopPoint-ID: {pointInfo.id}</div><small>Position från OTP:s analysunderlag</small></>}</>}</div>{error&&<div className="notice">{error}</div>}</section>{!reviewPanelOpen&&<button type="button" className="review-open-button" onClick={()=>setReviewPanelOpen(true)} aria-label="Visa detaljpanelen">← Visa detaljer</button>}<aside className="review" hidden={!reviewPanelOpen}><div className="review-heading"><div className="eyebrow">Granskning</div><button type="button" className="review-close-button" onClick={()=>setReviewPanelOpen(false)} aria-label="Dölj detaljpanelen" title="Dölj detaljpanelen">✕</button></div><div className="review-tabs" role="tablist" aria-label="Detaljpanel"><button role="tab" aria-selected={tab==="information"} className={tab==="information"?"active":""} onClick={()=>setTab("information")}>Information</button><button role="tab" aria-selected={tab==="comparison"} className={tab==="comparison"?"active":""} onClick={()=>setTab("comparison")}>Jämförelse</button><button role="tab" aria-selected={tab==="osm"} className={tab==="osm"?"active":""} onClick={()=>setTab("osm")}>OSM-ändring</button></div>{tab==="osm"&&<div><h2>OSM-ändring</h2>{sidebarPerspective==='areas'?<section><h3>Områdesanalys</h3><p className="hint">Analysera alla GKM-förbindelser i valt hållplatsområde gemensamt mot OSM. Resultaten är preliminära tills överlappande segment har slagits samman.</p><button type="button" disabled={osmAnalysisBusy||!stopAreaSelected} onClick={()=>{void analyzeStopAreaOsm();}}>{osmAnalysisBusy?'Analyserar...':'Hitta saknade OSM-sträckor i området'}</button>{osmAnalysisSummary&&<p className="hint" role="status">{osmAnalysisSummary}</p>}{areaRestoreError&&<div role="alert" style={{border:'1px solid #b42318',borderLeft:'4px solid #b42318',borderRadius:6,background:'#fef3f2',color:'#912018',padding:12,margin:'8px 0',lineHeight:1.5}}><strong>Områdesgranskningen kan inte återställas</strong><p>{areaRestoreError}</p><p>Tidigare sparad områdesgranskning har inte skrivits över. Nya ändringar kan inte sparas eller godkännas innan återställningen fungerar.</p></div>}{osmCandidates.length>0&&<><p className="hint">Välj en representativ korridor för att granska geometrin. Utkastet är inte en verifierad OSM-anslutning och ska inte exporteras innan anslutningsnoderna har kontrollerats.</p><p className="hint">Granskning: {osmCandidates.filter((_,i)=>mergedAway[i]===undefined&&!areaCorridorDecisions[i]).length} ej granskade, {osmCandidates.filter((_,i)=>areaCorridorDecisions[i]==='keep').length} behållna, {osmCandidates.filter((_,i)=>areaCorridorDecisions[i]==='reject').length} avfärdade.</p><button type="button" disabled={!bulkPending.length||!bulkIndices.some(i=>areaCorridorDecisions[i]==='keep')||(draftAreaCorridor!==null&&bulkPending.includes(draftAreaCorridor))} onClick={dismissRemaining}>Avfärda övriga korridorer ({bulkPending.length})</button>{draftAreaCorridor!==null&&bulkPending.includes(draftAreaCorridor)&&<p className="hint">Markera korridoren som redigeras som behållen innan massavfärdning.</p>}{bulkDismissed.length>0&&<button type="button" onClick={undoBulkDismiss}>Ångra massavfärdning</button>}<section><h4>Exportera OSM-ändringar för området</h4>{!canExportReviews()&&<p role="status">{exportPausedMessage}</p>}<p>{currentAreaExportIds.length} godkända för export.</p><button type="button" disabled={!canExportReviews()||!currentAreaExportIds.length} onClick={()=>{void exportOsmChange(currentAreaExportIds,stopAreaSelected);}}>Exportera {currentAreaExportIds.length} godkända korridorer (.osc)</button>{queueExportStatus&&<p role="status">{queueExportStatus}</p>}</section><label><input type="checkbox" checked={showRejectedCorridors} onChange={event=>setShowRejectedCorridors(event.target.checked)}/> Visa även avfärdade korridorer</label><label htmlFor="area-corridor-select">Turkos korridor</label><select id="area-corridor-select" value={activeOsmCandidate??''} onChange={event=>setActiveOsmCandidate(event.target.value===''?null:Number(event.target.value))}><option value="">Välj korridor</option>{osmCandidates.map((candidate,index)=>mergedAway[index]!==undefined||(areaCorridorDecisions[index]==='reject'&&!showRejectedCorridors)?null:<option key={index} value={index}>Korridor {index+1}, {(areaEditedLength(index)??getGeographicLength(candidate.line,{projection:'EPSG:3857'})).toFixed(1)} m, {areaCorridorDecisions[index]==='keep'?'behåll':areaCorridorDecisions[index]==='reject'?'avfärdad':'ej granskad'}</option>)}</select>{activeOsmCandidate!==null&&osmCandidates[activeOsmCandidate]&&<div><p>Ursprunglig korridor: {getGeographicLength(osmCandidates[activeOsmCandidate].line,{projection:'EPSG:3857'}).toFixed(1)} m.{areaEditedLength(activeOsmCandidate)!==null&&<> Redigerat förslag: <strong>{areaEditedLength(activeOsmCandidate)?.toFixed(1)} m</strong>.</>}</p>{osmDraftCount>0&&draftAreaCorridor!==null&&draftAreaCorridor!==activeOsmCandidate&&<p role="status" className="hint">Det redigerbara utkastet och de orange anslutningspunkterna hör fortfarande till korridor {draftAreaCorridor+1}. Klicka på Kopiera korridor till redigerbart utkast för att byta arbetssträcka. Det aktuella utkastet sparas i den här analysen innan du byter.</p>}<div style={{display:'grid',gap:12,margin:'12px 0',padding:12,border:'1px solid #e4e7ec',borderRadius:12}}><div style={{display:'flex',gap:8,flexWrap:'wrap'}}><button type="button" style={{border:'1px solid #d0d5dd',borderRadius:8,padding:'8px 12px',background:'#fff',color:'#344054'}} onClick={()=>updateAreaCorridorDecision(activeOsmCandidate,'keep')}>Behåll</button><button type="button" style={{border:'1px solid #d0d5dd',borderRadius:8,padding:'8px 12px',background:'#fff',color:'#344054'}} onClick={()=>{updateAreaCorridorDecision(activeOsmCandidate,'reject');setAreaAction('review');}}>Avfärda</button>{areaCorridorDecisions[activeOsmCandidate]&&<button type="button" onClick={()=>updateAreaCorridorDecision(activeOsmCandidate,null)}>Ångra beslut</button>}</div>{areaAction==='review'?<><strong>Justera förslag</strong>{draftAreaCorridor===activeOsmCandidate&&<><label>Vägtyp<select value={corridorTags(areaDraftsRef.current[activeOsmCandidate]).highway} onChange={e=>updateCorridorTags(activeOsmCandidate,{highway:e.target.value})}><option value="footway">Gångväg (footway)</option><option value="path">Stig (path)</option><option value="pedestrian">Gågata (pedestrian)</option><option value="steps">Trappa (steps)</option></select></label><label>Beläggning (valfri)<input value={corridorTags(areaDraftsRef.current[activeOsmCandidate]).surface} onChange={e=>updateCorridorTags(activeOsmCandidate,{surface:e.target.value})}/></label></>}<button type="button" onClick={()=>{useCandidateAsDraft(osmCandidates[activeOsmCandidate],activeOsmCandidate);setAreaAction('edit');setOsmEditMode('modify');}}>Redigera geometri</button><button type="button" onClick={()=>{setAreaAction('merge');setMergeCorridor(null);setMergedCorridor(null);setOsmStatus('');}}>Sammanfoga korridorer</button><button type="button" onClick={()=>{useCandidateAsDraft(osmCandidates[activeOsmCandidate],activeOsmCandidate);validateAreaTopology();}}>Kontrollera topologi</button><button type="button" disabled={guestMode||!!areaRestoreError||osmAnalysisBusy||!areaStorageRef.current||areaStorageRef.current.area!==stopAreaSelected} title={guestMode?"Logga in för att godkänna och spara":undefined} onClick={()=>{if(draftAreaCorridorRef.current!==activeOsmCandidate)useCandidateAsDraft(osmCandidates[activeOsmCandidate],activeOsmCandidate);validateAreaTopology(true);}}>Godkänn och spara</button>{approvalBlocked&&<div ref={approvalErrorRef} role="alert" tabIndex={-1} style={{border:'1px solid #b42318',borderLeft:'4px solid #b42318',borderRadius:6,background:'#fef3f2',color:'#912018',padding:12,margin:'8px 0',lineHeight:1.5}}><strong>Förslaget kan inte godkännas</strong><p>{osmStatus.replace('Förslaget kan inte godkännas: ','')}</p><p>Använd Justera OSM-anslutningar och Flytta anslutningspunkter för att korrigera anslutningarna. Kontrollera sedan topologin igen.</p></div>}{mergeHistoryRef.current.length>0&&<button type="button" onClick={()=>{if(window.confirm('Ångra senaste sammanfogningen? Ändringar som gjorts efter sammanfogningen återställs också.'))undoCorridorMerge();}}>Ångra senaste sammanfogning</button>}<button type="button" disabled={!osmWalkwayStatus.includes('tillgängliga för snappning')} onClick={()=>{useCandidateAsDraft(osmCandidates[activeOsmCandidate],activeOsmCandidate);setAreaAction('anchors');}}>Justera OSM-anslutningar</button></>:areaAction==='merge'?<><strong>Sammanfoga korridorer</strong><p className="hint">Välj den andra korridoren direkt i kartan eller i listan.</p><span style={{color:'#be185d'}}>● Korridor {activeOsmCandidate+1}</span><label style={{color:'#6941c6'}}>● Andra korridoren<select value={mergeCorridor??''} onChange={event=>{setMergeCorridor(event.target.value===''?null:Number(event.target.value));setMergedCorridor(null);setOsmStatus('');}}><option value="">Välj korridor</option>{osmCandidates.map((_,i)=>i===activeOsmCandidate||mergedAway[i]!==undefined||areaCorridorDecisions[i]==='reject'?null:<option key={i} value={i}>Korridor {i+1}</option>)}</select></label><button type="button" style={{background:'#6941c6',color:'#fff',border:'1px solid #6941c6',borderRadius:8,padding:10}} disabled={mergeCorridor===null||mergeCorridor===activeOsmCandidate} onClick={previewCorridorMerge}>Förhandsvisa sammanfogning</button>{mergedCorridor&&<button type="button" onClick={confirmCorridorMerge}>Bekräfta sammanfogning</button>}{osmStatus&&!approvalBlocked&&<p role="status">{osmStatus}</p>}<button type="button" onClick={()=>{setAreaAction('review');setMergeCorridor(null);setMergedCorridor(null);setOsmStatus('');}}>Avbryt</button></>:areaAction==='edit'?<><p className="hint">Dra brytpunkter för att flytta dem. Dra på linjen för att lägga till en punkt. Alt + klick på en brytpunkt tar bort den.</p><button type="button" onClick={()=>{setOsmEditMode('idle');setAreaAction('review');}}>Klar</button></>:<><p className="hint">Placera anslutningspunkterna på befintliga OSM-vägar.</p><button type="button" onClick={()=>prepareAreaAnchors()}>Flytta anslutningspunkter</button><button type="button" onClick={()=>{setEditingOsmAnchors(false);setAreaAction('review');}}>Klar</button></>}</div><p className="hint">{osmWalkwayStatus}</p><p className="hint">Orange punkter är preliminära. Gröna punkter har en vald OSM-anslutning. Topologin måste fortfarande kontrolleras vid export. Verifierad .osc-export för områdeskorridorer återstår.</p></div>}{osmStatus&&!approvalBlocked&&<p role="status">{osmStatus}</p>}</>}</section>:!selectedCase?<p>Välj ett granskningsärende först.</p>:<><p>Ärende: <strong>{selectedCase.case_id}</strong></p><p className="hint">Skapa eller rita ett utkast direkt i kartan. GKM-kopian är en utgångspunkt, inte en verifierad saknad OSM-förbindelse.</p>{candidateSearchMessage&&<p role="status">{candidateSearchMessage}</p>}{provisionalGapsError&&<p role="alert">{provisionalGapsError} Kör skriptet analyze_amhult_provisional_osm_gaps.py för att skapa filen lokalt.</p>}<section style={{border:'1px solid #ddd',borderRadius:6,padding:10,marginBottom:12}}><h3>Generell avvikelseanalys</h3><p className="hint">Kandidaterna markerar skillnader mellan GKM och OTP. De är inte verifierade OSM-fel eller färdiga redigeringsförslag. Lila K markerar centrum, grön I ingång och röd U utgång. Lila linjer visar analyserade GKM-avvikelser, vald kandidat markeras rosa. Markörerna är analyspositioner, inte verifierad OSM-geometri.</p>{divergenceError&&<p role="alert">{divergenceError}</p>}{divergenceSegmentsError&&<p role="alert">{divergenceSegmentsError} Kör analysskriptet och lägg till den genererade filen i projektet.</p>}{!divergenceData&&!divergenceError&&<p>Läser kandidatunderlag...</p>}{divergenceData&&!showDivergences&&<p>Avvikelselagret är avstängt under Kartlager.</p>}{divergenceData&&showDivergences&&<p>{selectedDivergences.length?`${selectedDivergences.length} kandidater kopplade till ärendet.`:'Inga kandidater kopplade till detta ärende i paranalysen.'}</p>}{selectedDivergences.map(candidate=><div key={candidate.id} style={{padding:'6px 0',borderTop:'1px solid #ddd'}}><strong>{candidate.id}</strong><p>Berörda par: {candidate.affectedPairs}, segment: {candidate.segmentInstances}. Medianlängd: {candidate.medianLength===null?'saknas':candidate.medianLength.toLocaleString('sv-SE',{maximumFractionDigits:1})+' m'}. Största avstånd GKM till OTP: {candidate.maxDistance===null?'saknas':candidate.maxDistance.toLocaleString('sv-SE',{maximumFractionDigits:1})+' m'}.</p><button type="button" onClick={()=>{setHighlightedDivergence(candidate.id);const features=[...divergenceSource.current.getFeatures(),...divergenceSegmentSource.current.getFeatures(),...provisionalGapSource.current.getFeatures()].filter(f=>f.get('candidate_id')===candidate.id);const extent=createEmpty();for(const f of features){const e=f.getGeometry()?.getExtent();if(e)extend(extent,e);}if(!isEmpty(extent))mapRef.current?.getView().fit(extent,{padding:[100,100,100,100],maxZoom:18,duration:250});}}>Visa kandidat i kartan</button>{provisionalGaps?.features.filter(f=>f.properties?.candidate_id===candidate.id).map((gap,index)=><div key={index} style={{marginTop:8,padding:8,border:'1px solid #16a34a',borderRadius:6}}><strong>Möjlig saknad OSM-sträcka: {Number(gap.properties?.length_m??0).toLocaleString('sv-SE')} m</strong><p className="hint">Grön linje är GKM-förslaget. Orange punkter och streckade linjer visar preliminära OSM-anslutningar.</p><label><input type="checkbox" checked={showOsmConnections} onChange={e=>setShowOsmConnections(e.target.checked)}/> Visa föreslagna anslutningar</label><button type="button" onClick={()=>{if(highlightedDivergence!==candidate.id){setHighlightedDivergence(candidate.id);setEditingOsmAnchors(true);setOsmEditMode('idle');}else setEditingOsmAnchors(v=>!v);}}>{editingOsmAnchors&&highlightedDivergence===candidate.id?'Avsluta redigering av anslutningar':'Flytta anslutningspunkter i kartan'}</button>{editingOsmAnchors&&<p className="hint">Dra orange punkter längs befintliga OSM-gångvägar när OSM-underlaget är laddat. Utan underlag är flyttning avstängd. Inga noder skapas automatiskt.</p>}<p className="hint" role="status">{osmWalkwayStatus}</p>{Array.isArray(gap.properties?.endpoint_checks)&&(gap.properties.endpoint_checks as Array<Record<string,unknown>>).map((check,i)=><p key={i} className="hint">{i===0?'Start':'Slut'}: OSM-way {String(check.nearest_walkable_osm_way_id??'?')}, {String(check.distance_to_way_m??'?')} m till föreslagen anslutningspunkt. {check.connection_requires_new_node?'Ny nod föreslagen.':'Befintlig nod möjlig.'} Ej godkänd.</p>)}<button type="button" onClick={()=>{const features=new GeoJSON().readFeatures({type:'FeatureCollection',features:[gap]},{dataProjection:'EPSG:4326',featureProjection:'EPSG:3857'});const geometry=features[0]?.getGeometry();if(!(geometry instanceof LineString))return;const points=highlightedDivergence===candidate.id?osmAnchorSource.current.getFeatures():suggestedRouteAnchors(candidate.id);
const coordinates=geometry.getCoordinates();
for(const point of points){
  const position=point.getGeometry()?.getCoordinates();
  if(!position)continue;
  if(point.get('endpoint_index')===0)coordinates.unshift(position);
  if(point.get('endpoint_index')===1)coordinates.push(position);
}
const proposal=new LineString(coordinates);
routeDraftAnchors.current=points;
connectedDraftCandidateRef.current=candidate.id;osmDraftSource.current.clear();osmDraftSource.current.addFeature(new Feature(proposal.clone()));setOsmDraftCount(1);setOsmEditMode('idle');setOsmStatus('Rödrosa streckad linje med vit kontur är nu aktivt OSM-utkast. Välj Redigera linjens punkter för att ändra geometrin.');setHighlightedDivergence(candidate.id);}}>Använd som redigerbart förslag</button></div>)}</div>)}</section><button type="button" disabled={osmAnalysisBusy||!routeFiles.length} onClick={analyzeSelectedOsm}>{osmAnalysisBusy?'Analyserar...':'Hitta GKM-sträckor som saknas i OSM'}</button>{osmAnalysisSummary&&<p className="hint">{osmAnalysisSummary}</p>}{sidebarPerspective==='routes'&&osmCandidates.map((candidate,index)=><div key={index} style={{border:activeOsmCandidate===index?'2px solid #0e7490':'1px solid #ddd',padding:'8px',marginBottom:'8px',borderRadius:'6px'}}><p>Kandidat {index+1}: {candidate.length.toFixed(1)} m, {candidate.kind==='network'?'nätverksavvikelse':'geometrisk avvikelse'}. Närmaste OSM-vägar: {candidate.startWay} och {candidate.endWay}.</p><button type="button" onClick={()=>useCandidateAsDraft(candidate,index)}>{activeOsmCandidate===index?'Vald kandidat, använd igen':'Använd som redigerbart förslag'}</button></div>)}<details><summary>Manuellt alternativ</summary><button type="button" onClick={useGkmAsOsmDraft}>Använd GKM-geometri som utkast</button></details><button type="button" onClick={()=>setOsmEditMode(osmEditMode==='draw'?'idle':'draw')}>{osmEditMode==='draw'?'Avbryt ritning':'Rita ny linje i kartan'}</button><button type="button" disabled={!osmDraftCount} onClick={()=>setOsmEditMode(osmEditMode==='modify'?'idle':'modify')}>{osmEditMode==='modify'?'Avsluta redigering':'Redigera linjens punkter'}</button><button type="button" disabled={!osmDraftCount} onClick={()=>{osmDraftSource.current.clear();connectedDraftCandidateRef.current=null;setOsmDraftCount(0);setOsmEditMode('idle');setOsmStatus('Utkastet rensat.');}}>Rensa utkast</button><p role="status">{osmDraftCount?'Aktivt OSM-utkast finns i kartan, '+(osmEditMode==='modify'?'redigering av linjens punkter är på.':'välj Redigera linjens punkter för att justera det.'):'Inget utkast skapat.'}</p><label>Vägtyp<select value={osmHighway} onChange={e=>setOsmHighway(e.target.value)}><option value="footway">Gångväg (footway)</option><option value="path">Stig (path)</option><option value="pedestrian">Gågata (pedestrian)</option><option value="steps">Trappa (steps)</option></select></label><label>Beläggning (valfri)<input value={osmSurface} onChange={e=>setOsmSurface(e.target.value)} placeholder="Till exempel asphalt"/></label><label>Granskningskommentar<textarea rows={3} value={osmNote} onChange={e=>setOsmNote(e.target.value)}/></label><div><strong>Beslut för vald kandidat</strong><p className="hint">Kandidat: {highlightedDivergence??'ingen vald'}</p><button type="button" disabled={guestMode||!osmDraftCount||!highlightedDivergence} title={guestMode?"Logga in för att spara":undefined} onClick={()=>saveOsmQueueEntry('draft')}>Spara som påbörjad</button><button type="button" disabled={guestMode||!osmDraftCount||!highlightedDivergence} title={guestMode?"Logga in för att godkänna":undefined} onClick={()=>saveOsmQueueEntry('approved')}>Godkänn förslag</button><button type="button" disabled={guestMode||!osmDraftCount||!highlightedDivergence} title={guestMode?'Logga in för att avvisa förslaget':undefined} onClick={()=>saveOsmQueueEntry('rejected')}>Avvisa förslag</button></div><button type="button" disabled={!canExportReviews()||!osmDraftCount} onClick={exportOsmDraft}>Exportera OSM-utkast för JOSM (.osm)</button><p className="hint">Exporten skapar en JOSM-granskningsfil med nya gångvägar och anslutningsnoder i befintliga OSM-vägar. Vid export hämtas aktuella versioner och taggar från OSM. Om nätverket har ändrats eller uppgifterna inte kan hämtas stoppas exporten. Granska filen i JOSM före eventuell uppladdning. Ingen data skickas till OSM.</p>{osmStatus&&!approvalBlocked&&<p role="status">{osmStatus}</p>}</>}</div>}{tab==="information"&&<div><h2>{inspected==="stop"?(pointInfo?.gkmEndpoint?"Ändpunkt enligt GKM":"Hållplatsläge"):inspected==="gkm"?"GKM-gånglänk":inspected==="otp"?"OTP-rutt":"Klicka på kartan"}</h2>{inspected==="stop"&&pointInfo?.gkmEndpoint&&<p className="hint">Linjeände i GKM:s geometri, inte en verifierad aktuell hållplatsposition. Aktuell hållplatsposition saknas för minst ett läge i förbindelsen.</p>}{inspected==="stop"&&!pointInfo?.gkmEndpoint&&<>{detail("GID",pointInfo?.id)}{detail("Roll",pointInfo?.role)}<p className="hint">Namn, läge och giltighet kräver kompletterad export från GWS.</p></>}{(inspected==="gkm"||inspected==="otp")&&<>{detail("Från GID",selectedCase?.start_gid)}{detail("Till GID",selectedCase?.end_gid)}{Object.entries(selectedProperties??{}).filter(([key])=>key!=="case_id").map(([key,value])=><div key={key}>{detail(key,value)}</div>)}<p className="hint">Hastighet, tid och giltighet behöver tillföras från källdata.</p></>}</div>}{tab==="comparison"&&<div><h2>Jämförelse</h2>{detail("Från GID",selectedCase?.start_gid)}{detail("Till GID",selectedCase?.end_gid)}{detail("GKM",metricFormat(gkmValue))}{detail("OTP",metricFormat(otpValue))}{detail("Skillnad (OTP − GKM)",metricDifference===null?'Ej tillgängligt':(metricDifference>0?'+':'')+metricFormat(metricDifference<0?-metricDifference:metricDifference)+(metricDifference<0?(comparisonMode==='time'?' snabbare':' kortare'):'')+(metricDifference>0?(comparisonMode==='time'?' långsammare':' längre'):''))}{detail("Skillnad i procent",metricPercent===null?'Ej tillgängligt':(metricPercent>0?'+':'')+metricPercent.toLocaleString('sv-SE',{maximumFractionDigits:1})+' %')}<h3>Geometrisk överensstämmelse</h3>
{detail("Kvalitetskategori",qualityLabel(selectedCase?.quality_category))}
{detail("Symmetrisk linjetäckning",qualityPercent("symmetric_line_coverage_pct"))}
{detail("GKM nära OTP",qualityPercent("gkm_line_near_otp_pct"))}
{detail("OTP nära GKM",qualityPercent("otp_line_near_gkm_pct"))}
{detail("Hausdorffavstånd",qualityMeters("hausdorff_distance_m"))}
<p className="hint">Linjetäckningen mäts med 5 meters tolerans.</p>
{selectedCase && sidebarPerspective === 'routes' && <section>
  {endpointHints.map(hint => <p key={hint}>{hint}</p>)}
  <h3>Bedömning av sträckan</h3>
  {referenceDismissed
    ? <p>Ingen OSM-åtgärd. Orsak: avvikelse i GKM-underlaget.</p>
    : <p className="hint">Om skillnaden beror på GKM-underlaget kan du avsluta granskningen av sträckan här.</p>}
  <button type="button" disabled={guestMode||Boolean(reviewStorageError)} title={guestMode?"Logga in för att spara bedömningen":undefined} onClick={toggleReferenceDecision}>
    {referenceDismissed ? 'Återöppna sträckan' : 'Ingen OSM-åtgärd, avvikelse i GKM-underlaget'}
  </button>
</section>}
{comparisonMode==='time'&&<p className="hint">Visar källornas rapporterade tider. Tiderna kan bygga på olika hastighetsmodeller.</p>}</div>}</aside></main></div><section className="review-queue" hidden={activeView!=="queue"} style={{padding:"20px 24px",maxWidth:1000,margin:"0 auto",width:"100%",boxSizing:"border-box"}}><h2>Granskningskö</h2>
{queueOpenError&&<p role="alert">{queueOpenError}</p>}

<p className="hint">
  Förslagen sparas lokalt i den här webbläsaren.
  Gemensam lagring återstår.
</p>
{activeView==='queue'&&<ReviewInventory names={Object.fromEntries((data?.cases??[]).flatMap(c=>(c.stop_areas??[]).map(a=>[a.gid,a.name??a.gid])))}/>}

<section style={{padding:0,marginBottom:12}}>
<section aria-label="Summering av granskningskö"
  style={{display:'grid',gridTemplateColumns:'repeat(auto-fit,minmax(150px,1fr))',gap:12,margin:'20px 0'}}>
  {([
    ['approved','Godkända','#277a61'],
    ['draft','Påbörjade','#2563eb'],
    ['stale','Behöver godkännas på nytt','#a16207'],
    ['rejected','Avvisade','#64748b']
  ] as const).map(([status,label,color])=>
    <div key={status} style={{background:'#fff',border:'1px solid #ddd',borderTop:'3px solid '+color,borderRadius:8,padding:16}}>
      <div style={{fontSize:28,fontWeight:700,color}}>{Object.values(osmQueue).filter(e=>e.status===status).length}</div>
      <div style={{fontSize:13,marginTop:4}}>{label}</div>
    </div>
  )}
</section>

<div style={{display:'flex',alignItems:'center',justifyContent:'space-between',flexWrap:'wrap',gap:12,marginBottom:16}}>
  <label>Visa status <select value={osmQueueFilter} onChange={e=>setOsmQueueFilter(e.target.value as typeof osmQueueFilter)}>
    <option value="all">Alla</option>
    <option value="draft">Påbörjade</option>
    <option value="approved">Godkända</option>
    <option value="rejected">Avvisade</option>
    <option value="stale">Behöver godkännas på nytt</option>
  </select></label>
</div>

<div style={{background:'#f8fafc',border:'1px solid #ddd',borderRadius:8,padding:16,marginBottom:16}}>
  <h3 style={{marginTop:0}}>Exportera ändringsförslag</h3>
  {!canExportReviews()&&<p role="status">{exportPausedMessage}</p>}
  <p>{osmExportSelection.filter(id=>isExportable(id,osmQueue[id])).length} godkända markerade för export.</p>
  <div style={{display:'flex',gap:8,flexWrap:'wrap'}}>
    <button type="button" onClick={()=>setOsmExportSelection(Object.entries(osmQueue).filter(([id,e])=>isExportable(id,e)).map(([id])=>id))}>Markera alla godkända</button>
    <button type="button" onClick={()=>setOsmExportSelection([])}>Avmarkera</button>
    <button type="button" className="primary" disabled={!canExportReviews()||!osmExportSelection.some(id=>isExportable(id,osmQueue[id]))} onClick={()=>{void exportOsmChange();}}>Exportera markerade till OSMChange (.osc)</button>
  </div>
  {queueExportStatus&&<p role="status">{queueExportStatus}</p>}
</div>

{!Object.keys(osmQueue).length?
  <div style={{border:'1px dashed #bbb',borderRadius:8,padding:32,textAlign:'center',marginBottom:16}}>
    <strong>{queueStorageError?'Inga köposter kan visas.':'Granskningskön är tom.'}</strong>
    <p className="hint">Sparade ändringsförslag visas här när du har granskat gångnätet.</p>
  </div>:
  !Object.values(osmQueue).some(e=>osmQueueFilter==='all'||e.status===osmQueueFilter)&&
  <p>Inga förslag matchar valt statusfilter.</p>
}

{groupQueue(Object.fromEntries(Object.entries(osmQueue).filter(([,e])=>osmQueueFilter==='all'||e.status===osmQueueFilter)),Object.fromEntries((data?.cases??[]).flatMap(c=>(c.stop_areas??[]).map(a=>[a.gid,a.name??a.gid]))),Object.fromEntries((data?.cases??[]).map(c=>[c.case_id,(c.stop_areas??[]).map(a=>a.gid)]))).map(group=>
  <details key={group.key} open style={{background:'#fff',border:'1px solid #ddd',borderRadius:8,marginBottom:12}}>
    <summary style={{cursor:'pointer',padding:'16px',fontWeight:600}}>
      {group.name} ({group.items.length})
      <span style={{fontSize:12,fontWeight:400,color:'#277a61',marginLeft:12}}>
        {group.items.filter(i=>i.entry.status==='approved').length} godkända
      </span>
    </summary>
    {group.items.map(({id,entry:e,label})=>
      <div key={id} style={{padding:'14px 16px',borderTop:'1px solid #e5e7eb',display:'flex',alignItems:'center',justifyContent:'space-between',gap:12,flexWrap:'wrap'}}>
        <div style={{flex:'1 1 200px'}}>
          <strong title={id}>{label}</strong>
          <p className="hint" style={{margin:'6px 0',color:e.status==='approved'?'#277a61':e.status==='stale'?'#a16207':'#64748b'}}>
            <span aria-hidden="true">{e.status==='approved'?'✓ ':e.status==='stale'?'⚠ ':'● '}</span>
            {e.status==='approved'?'Godkänd':e.status==='rejected'?'Avvisad':e.status==='stale'?'Behöver godkännas på nytt':'Påbörjad'}, {new Date(e.updatedAt).toLocaleString('sv-SE')}
          </p>
          {isExportable(id,e)&&<label><input type="checkbox" checked={osmExportSelection.includes(id)} onChange={event=>setOsmExportSelection(previous=>event.target.checked?[...new Set([...previous,id])]:previous.filter(value=>value!==id))}/> Ta med i export</label>}
        </div>
        <button type="button" onClick={()=>openQueueEntry(id)}>Öppna sparat förslag</button>
      </div>
    )}
  </details>
)}


</section></section></div>;
}



