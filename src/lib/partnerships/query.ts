import {queryOptions} from '@tanstack/react-query';
import type {Dataset} from './types';
import {loadPartnerships} from './partnerships.functions';
export const partnershipQueryOptions=queryOptions({queryKey:['partnership-registry'],queryFn:async()=>JSON.parse(await loadPartnerships()) as Dataset,staleTime:30000});
