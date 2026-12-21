import { type Route } from '@angular/router';
import { provideSpartanHlm } from '@taube-bot/shared/helm/utils/overlay';
import { AuditPage, VaultPage } from '@taube-bot/vault/web-feature';

export default [
  { path: '', component: VaultPage, providers: [provideSpartanHlm()] },
  { path: ':id', component: VaultPage, providers: [provideSpartanHlm()] },
] satisfies Route[];
export const auditRoutes = [
  { path: '', component: AuditPage, providers: [provideSpartanHlm()] },
] satisfies Route[];
