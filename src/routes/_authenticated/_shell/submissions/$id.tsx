import {createFileRoute,getRouteApi,Link} from "@tanstack/react-router";
import {useQuery} from "@tanstack/react-query";
import {useServerFn} from "@tanstack/react-start";
import {loadSubmissionData} from "@/lib/submissions/submissions.functions";
import {SubmissionDetail} from "@/components/portal/SubmissionDetail";
import {DocumentSubmissionDetail} from "@/components/portal/DocumentSubmissionDetail";
import {InstitutionSubmissionDetail} from "@/components/portal/InstitutionSubmissionDetail";
import {useLang} from "@/lib/lang-context";
import {at} from "@/lib/access/text";
export const Route=createFileRoute("/_authenticated/_shell/submissions/$id")({head:()=>({meta:[{title:"مراجعة طلب مؤسسة | OID"},{name:"description",content:"مقارنة التعديلات المقترحة ومراجعة التعارضات قبل الاعتماد."},{property:"og:title",content:"مراجعة طلب مؤسسة | OID"},{property:"og:description",content:"تفاصيل الطلب والتغييرات وملاحظات الإعادة."},{property:"og:type",content:"website"},{name:"twitter:card",content:"summary"}]}),component:Detail});
function Detail(){const {id}=getRouteApi("/_authenticated/_shell/submissions/$id").useParams();const {lang}=useLang();const load=useServerFn(loadSubmissionData);const {data}=useQuery({queryKey:["submission-data"],queryFn:()=>load()});const s=data?.submissions.find(s=>s.id===id);return <section className="space-y-5"><Link to="/submissions" className="text-primary underline">{at(lang,"acc.back")}</Link><h1 className="text-2xl font-bold">{at(lang,"sub.inbox")}</h1>{ s ? (s.module === "partnerships" ? <SubmissionDetail key={s.id} submission={s} items={data?.items.filter(i=>i.submission_id===s.id)??[]}/> : s.module === "institution_profile" ? <InstitutionSubmissionDetail key={s.id} submission={s} items={data?.items.filter(i=>i.submission_id===s.id)??[]}/> : <DocumentSubmissionDetail key={s.id} submission={s}/>) : <p role="alert">{at(lang,"notif.unavailable")}</p> }</section>;}
