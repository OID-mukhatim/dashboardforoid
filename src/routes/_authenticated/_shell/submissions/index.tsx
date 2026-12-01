import {createFileRoute} from "@tanstack/react-router";
import {InboxPage} from "@/components/portal/InboxPage";
export const Route=createFileRoute("/_authenticated/_shell/submissions/")({head:()=>({meta:[{title:"الطلبات الواردة | OID"},{name:"description",content:"مراجعة طلبات المؤسسات وإعادتها واعتمادها."},{property:"og:title",content:"الطلبات الواردة | OID"},{property:"og:description",content:"طلبات الشراكات من المؤسسات والمكتب."},{property:"og:type",content:"website"},{name:"twitter:card",content:"summary"}]}),component:InboxPage});
