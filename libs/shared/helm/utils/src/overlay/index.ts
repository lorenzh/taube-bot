// Own entry point: behind the main entry, `provideSpartanHlm` would pull the CDK overlay (about
// 45 kB) into the initial bundle, because the workspace libraries declare no `sideEffects: false`.
export * from './provide-spartan-hlm';
