// Manual gated publication only. Does not close or modify issues.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import {execFileSync,spawnSync} from 'node:child_process';
import {assertReleasePlatformContract,assertReleaseEvidenceFiles,assertV286CloudNativeRun,usesStandingReleaseWaivers,artistIterationScenarios} from './release-platform-contract.mjs';
import {assertDesktopMetadataGates,assertMobileMetadataGates} from './image-metadata-release-contract.mjs';
import {assertFivePlatformMobileRun,assertReleaseArtifactScope,assertUnsignedIosPackage,unsignedIosIpaInspectionPython,supplementalArtifactPolicyId,supplementalArtifactPolicySha256} from './release-artifact-scope.mjs';
const call=(command,args)=>execFileSync(command,args,{encoding:'utf8',timeout:600000,maxBuffer:8*1024*1024}).trim();
const version=JSON.parse(fs.readFileSync('package.json','utf8')).version;
const tag='v'+version, sha=call('git',['rev-parse','HEAD']);
const waiveWindowsArtistGpuV286=process.env.WAIVE_WINDOWS_ARTIST_GPU_V286==='true';
const waiveWindowsArtistGpuV292=process.env.WAIVE_WINDOWS_ARTIST_GPU_V292==='true';
const waiveWindowsArtistGpuV293=process.env.WAIVE_WINDOWS_ARTIST_GPU_V293==='true';
const waiveWindowsArtistGpuV294=process.env.WAIVE_WINDOWS_ARTIST_GPU_V294==='true';
const waiveWindowsArtistGpuV295=process.env.WAIVE_WINDOWS_ARTIST_GPU_V295==='true';
const waiveWindowsArtistGpuV300=process.env.WAIVE_WINDOWS_ARTIST_GPU_V300==='true';
const waiveWindowsArtistGpuV301=process.env.REVIEWED_V301_ROLE_RELEASE==="true";
const waiveWindowsArtistGpuV302=process.env.REVIEWED_V302_MOBILE_RELEASE==='true';
const waiveWindowsArtistGpuV303=process.env.REVIEWED_V303_CAPSULE_RELEASE==='true';
const waiveWindowsArtistGpuV304=process.env.REVIEWED_V304_MCP_RELEASE==='true';
const waiveWindowsArtistGpuV305=process.env.REVIEWED_V305_RESOURCES_RELEASE==='true';
const legacyGpuWaiver=waiveWindowsArtistGpuV286||waiveWindowsArtistGpuV292||waiveWindowsArtistGpuV293||waiveWindowsArtistGpuV294||waiveWindowsArtistGpuV295||waiveWindowsArtistGpuV300||waiveWindowsArtistGpuV301||waiveWindowsArtistGpuV302||waiveWindowsArtistGpuV303||waiveWindowsArtistGpuV304||waiveWindowsArtistGpuV305;
let reviewedIosFolder=process.env.REVIEWED_V300_IOS_FOLDER==='true';
const nativeRun=process.env.FEATURE_RUN;
let folderReview, observedIosJob, nativeAttempts;
const standingPolicy = usesStandingReleaseWaivers(version);
let skippedArtistGpu = false;
if (standingPolicy) {
  if (legacyGpuWaiver || reviewedIosFolder || !/^\d+$/.test(nativeRun ?? '')) {
    throw Error('Use a same-source native workflow run for the standing release policy');
  }
  const run = JSON.parse(call('gh',['run','view',nativeRun,'--json','headSha,status,conclusion,workflowName,jobs']));
  if (run.workflowName !== 'Native Client Feature Acceptance') throw Error('Unexpected feature workflow');
  const ios = run.jobs.find(job => job.name === 'ios-components (os)');
  skippedArtistGpu = run.jobs.find(job => job.name === 'windows-artist-local-proof')?.conclusion === 'skipped';
  reviewedIosFolder = ios?.conclusion === 'failure';
  observedIosJob = ios?.databaseId;
  assertV286CloudNativeRun(run, {sourceSha:sha, standingPolicy, skippedArtistGpu, reviewedIosFolder});
}
const waiveWindowsArtistGpu = legacyGpuWaiver || skippedArtistGpu;
if(waiveWindowsArtistGpuV305){
 if(reviewedIosFolder||waiveWindowsArtistGpuV304||waiveWindowsArtistGpuV303||waiveWindowsArtistGpuV302||waiveWindowsArtistGpuV301||version!=='3.0.5'||sha!=='c6b0890fe71c1bd9c75476e57f39b429cadc1610'||nativeRun!=='44964443841'||process.env.BUILD_RUN!=='44964438876'||process.env.MOBILE_RUN!=='44964441214')throw Error('Unexpected v3.0.5 source or workflow runs');
 const run=JSON.parse(call('gh',['run','view',nativeRun,'--json','headSha,status,conclusion,jobs']));
 const ios=run.jobs.find(job=>job.name==='ios-components (os)');
 reviewedIosFolder=ios?.conclusion==='failure';
 if(reviewedIosFolder)observedIosJob=ios.databaseId;
 assertV286CloudNativeRun(run,{sourceSha:sha,reviewedIosFolder,strictGpuMatrix305:true});
}
if(waiveWindowsArtistGpuV304){
 if(reviewedIosFolder||waiveWindowsArtistGpuV303||waiveWindowsArtistGpuV302||waiveWindowsArtistGpuV301||version!=='3.0.4'||sha!=='826e5e54105520f32d4aa880caf5a9d7bc5ebe93'||nativeRun!=='44923792104'||process.env.BUILD_RUN!=='44923782267'||process.env.MOBILE_RUN!=='44923787166')throw Error('Unexpected v3.0.4 source or workflow runs');
 const run=JSON.parse(call('gh',['run','view',nativeRun,'--json','headSha,status,conclusion,jobs']));
 const ios=run.jobs.find(job=>job.name==='ios-components (os)');
 reviewedIosFolder=ios?.conclusion==='failure';
 if(reviewedIosFolder)observedIosJob=ios.databaseId;
 assertV286CloudNativeRun(run,{sourceSha:sha,reviewedIosFolder,strictGpuMatrix304:true});
}
if(waiveWindowsArtistGpuV303){
 if(reviewedIosFolder||waiveWindowsArtistGpuV302||waiveWindowsArtistGpuV301||version!=='3.0.3'||sha!=='bd7378e8f7a7106158a6cb3e875202510c0afb58'||nativeRun!=='44899258107'||process.env.BUILD_RUN!=='44899253021'||process.env.MOBILE_RUN!=='44899255689')throw Error('Unexpected v3.0.3 source or workflow runs');
 const run=JSON.parse(call('gh',['run','view',nativeRun,'--json','headSha,status,conclusion,jobs']));
 const ios=run.jobs.find(job=>job.name==='ios-components (os)');
 reviewedIosFolder=ios?.conclusion==='failure';
 if(reviewedIosFolder)observedIosJob=ios.databaseId;
 assertV286CloudNativeRun(run,{sourceSha:sha,reviewedIosFolder,strictGpuMatrix303:true});
}
if(waiveWindowsArtistGpuV302){
 if(reviewedIosFolder||waiveWindowsArtistGpuV301||version!=='3.0.2'||sha!=='0b5e4b8268ba03a57706a74c7309bfbe3f928556'||nativeRun!=='44890842540'||process.env.BUILD_RUN!=='44890835829'||process.env.MOBILE_RUN!=='44890839642')throw Error('Unexpected v3.0.2 source or workflow runs');
 const run=JSON.parse(call('gh',['run','view',nativeRun,'--json','headSha,status,conclusion,jobs']));
 const ios=run.jobs.find(job=>job.name==='ios-components (os)');
 reviewedIosFolder=ios?.conclusion==='failure';
 if(reviewedIosFolder)observedIosJob=ios.databaseId;
 assertV286CloudNativeRun(run,{sourceSha:sha,reviewedIosFolder,strictGpuMatrix302:true});
}
if(waiveWindowsArtistGpuV301){
 if(reviewedIosFolder || version!=='3.0.1'||sha!=='a3cd315029c2bc4314d5a112d3e132806392c693'||nativeRun!=='44746230248'||process.env.BUILD_RUN!=='44746219032'||process.env.MOBILE_RUN!=='44746225000')throw Error('Not the reviewed v3.0.1 source and runs');
 nativeAttempts=JSON.parse(call('python3',['scripts/v301-complementary-runs.py','verify']));
 if(JSON.stringify(nativeAttempts)!==JSON.stringify(JSON.parse(fs.readFileSync('release-evidence/native-attempts.json','utf8'))))throw Error('Native job/artifact provenance changed');
 reviewedIosFolder=true;observedIosJob=nativeAttempts.originalIosOsJob;
}
if(reviewedIosFolder){
 if(!standingPolicy&&!waiveWindowsArtistGpuV305&&!waiveWindowsArtistGpuV304&&!waiveWindowsArtistGpuV303&&!waiveWindowsArtistGpuV302&&!waiveWindowsArtistGpuV301&&(!waiveWindowsArtistGpuV300||version!=='3.0.0'||sha!=='c02d3186fc1b014d3e3611e07b7698cd5c448713'||nativeRun!=='44707958871'||process.env.BUILD_RUN!=='44707970782'||process.env.MOBILE_RUN!=='44707964543'))throw Error('Not the reviewed v3.0.0 source and runs');
 const {checkFolderReview,assertOtherOutputReceipts}=await import('./v300-folder-review.mjs');
 folderReview=checkFolderReview('reviewed-ios-os',sha,observedIosJob,standingPolicy ? nativeRun : undefined);
 folderReview.otherOutputReceipts=assertOtherOutputReceipts('release-evidence/evidence',sha);
}
if(legacyGpuWaiver){
 if((waiveWindowsArtistGpuV286&&version!=='2.8.6')||(waiveWindowsArtistGpuV292&&version!=='2.9.2')||(waiveWindowsArtistGpuV293&&version!=='2.9.3')||(waiveWindowsArtistGpuV294&&version!=='2.9.4')||(waiveWindowsArtistGpuV295&&version!=='2.9.5')||(waiveWindowsArtistGpuV300&&version!=='3.0.0')||!/^\d+$/.test(nativeRun??''))throw Error('Explicit version-bound cloud acceptance workflow is required');
 if(!waiveWindowsArtistGpuV301&&!waiveWindowsArtistGpuV302&&!waiveWindowsArtistGpuV303&&!waiveWindowsArtistGpuV304&&!waiveWindowsArtistGpuV305)assertV286CloudNativeRun(JSON.parse(call('gh',['run','view',nativeRun,'--json','headSha,status,conclusion,jobs'])),{sourceSha:sha,reviewedIosFolder,strictGpuMatrix301:waiveWindowsArtistGpuV301,waiveWindowsArtistGpuV302,waiveWindowsArtistGpuV303,waiveWindowsArtistGpuV304,waiveWindowsArtistGpuV305});
}
const featureParity=JSON.parse(fs.readFileSync('release-evidence/feature-parity.json','utf8'));
assertReleasePlatformContract(featureParity,{standingPolicy,skippedArtistGpu,reviewedIosFolder,version,sourceSha:sha,waiveWindowsArtistGpuV286,waiveWindowsArtistGpuV292,waiveWindowsArtistGpuV293,waiveWindowsArtistGpuV294,waiveWindowsArtistGpuV295,waiveWindowsArtistGpuV300,waiveWindowsArtistGpuV301,waiveWindowsArtistGpuV302,waiveWindowsArtistGpuV303,waiveWindowsArtistGpuV304,waiveWindowsArtistGpuV305});
assertReleaseEvidenceFiles(featureParity,'release-evidence',{standingPolicy,skippedArtistGpu,reviewedIosFolder,waiveWindowsArtistGpuV286,waiveWindowsArtistGpuV292,waiveWindowsArtistGpuV293,waiveWindowsArtistGpuV294,waiveWindowsArtistGpuV295,waiveWindowsArtistGpuV300,waiveWindowsArtistGpuV301,waiveWindowsArtistGpuV302,waiveWindowsArtistGpuV303,waiveWindowsArtistGpuV304,waiveWindowsArtistGpuV305});
const buildRun=process.env.BUILD_RUN;
if(!/^\d+$/.test(buildRun??''))throw Error('A verified desktop build run is required');
const build=JSON.parse(call('gh',['run','view',buildRun,'--json','headSha,jobs']));
assertDesktopMetadataGates(build);
if((standingPolicy||waiveWindowsArtistGpu)&&build.headSha!==sha)throw Error('Desktop installers require the exact accepted source');
const desktopJobs=build.jobs.filter(job=>job.name.startsWith('build ('));
if(desktopJobs.length!==3||desktopJobs.some(job=>job.conclusion!=='success')||!build.jobs.some(job=>job.name==='mac-intel-smoke'&&job.conclusion==='success'))throw Error('All desktop builds and native Intel verification must pass');
const windows=desktopJobs.find(job=>job.name.includes('windows'));
for(const name of ['Decode final Windows installers with the actual NSIS decoder','Verify Windows clean installation and upgrade from 2.4.0','Verify real on-demand Agent download, startup and offline reuse']){
 if(!windows?.steps?.some(step=>step.name===name&&step.conclusion==='success'))throw Error('Required installation gate did not pass: '+name);
}
call('gh',['run','download',buildRun,'-n','packaged-smoke-windows','-D','windows-install-evidence']);
const installation=JSON.parse(fs.readFileSync('windows-install-evidence/upgrade-smoke/verification.json','utf8'));
const agent=JSON.parse(fs.readFileSync('windows-install-evidence/agent-smoke/verification.json','utf8'));
if(!installation.pass||installation.version!==version||!installation.userDataPreserved||!installation.legacyRuntimePreserved||!agent.pass)throw Error('Actual installation or Agent startup evidence missing');
// Retry only the publication tooling: installers must match every application file.
call('git',['diff','--exit-code',build.headSha,sha,'--','.',':!scripts/publish-verified-release.mjs',':!.github/workflows/build.yml']);
const mobileRun=process.env.MOBILE_RUN;
if(!/^\d+$/.test(mobileRun??''))throw Error('A verified mobile workflow run is required');
const mobile=JSON.parse(call('gh',['run','view',mobileRun,'--json','status,conclusion,headSha,jobs']));
assertFivePlatformMobileRun(mobile);
if((standingPolicy||waiveWindowsArtistGpu)&&mobile.headSha!==sha)throw Error('Mobile installers require the exact accepted source');
assertMobileMetadataGates(mobile);
call('git',['diff','--exit-code',mobile.headSha,sha,'--','mobile','shared','package.json','package-lock.json','scripts/build-mobile-metadata-runtime.mjs','scripts/prepare-agent-presentation.cjs']);
call('gh',['run','download',mobileRun,'-n','novelai-mobile-android-apk','-D','mobile-assets/android']);
call('gh',['run','download',mobileRun,'-n','novelai-mobile-ios-ipa-unsigned','-D','mobile-assets/ios']);
const desktop=[`Langbai-NovelAI-Studio-Setup-${version}.exe`,`Langbai-NovelAI-Studio-${version}.exe`,`Langbai-NovelAI-Studio-${version}-universal.dmg`,`Langbai-NovelAI-Studio-${version}.zip`,`Langbai-NovelAI-Studio-${version}.AppImage`,'latest.yml'].map(name=>path.join('release-assets',name));
const apk='mobile-assets/android/app-release.apk',ipa='mobile-assets/ios/novelai-mobile-unsigned.ipa';
const files=[...desktop,apk,ipa];
assertReleaseArtifactScope(files.map(file=>path.basename(file)),{version});
for(const file of files)if(!fs.existsSync(file)||fs.statSync(file).size===0)throw Error('Missing asset '+file);
// Package-only provenance is checked independently; five-platform native certification comes from featureParity.
const iosPackageReceipt=JSON.parse(fs.readFileSync('mobile-assets/ios/ios-package-verification.json','utf8'));
const iosPackageInspection=JSON.parse(call('python3',['-c',unsignedIosIpaInspectionPython,ipa]));
const mobileVersion=fs.readFileSync('mobile/pubspec.yaml','utf8').match(/^version:\s*(\d+\.\d+\.\d+)\+(\d+)\s*$/m);
if(!mobileVersion||mobileVersion[1]!==version)throw Error('Mobile source version differs from release');
assertUnsignedIosPackage(iosPackageReceipt,{version,buildNumber:mobileVersion[2],sourceSha:mobile.headSha,bytes:fs.statSync(ipa).size,sha256:iosPackageInspection.sha256,inspection:iosPackageInspection});
// The public APK must never point to draft/missing Agent files (HTTP 404).
const mobileTemplateAssets={};for(const [platform,file]of [['android',apk],['ios',ipa]]){const output='release-assets/'+platform+'-template-assets-verification.json';call('python3',['scripts/verify-mobile-template-assets.py',file,'--source-sha',sha,'--output',output]);mobileTemplateAssets[platform]=JSON.parse(fs.readFileSync(output,'utf8'));}
const androidSeed=JSON.parse(call('python3',['-c',"import zipfile,sys;z=zipfile.ZipFile(sys.argv[1]);assert not any(n.endswith('agent-rootfs.zip') for n in z.namelist());print(z.read('assets/agent/seed.json').decode())",apk]));
if(!androidSeed.url?.startsWith('https://github.com/2786886095/novelai-image-desktop/releases/download/agent-v'))throw Error('Missing on-demand Agent URL');
const component=JSON.parse(call('gh',['release','view','agent-v'+androidSeed.version,'--json','isDraft,assets']));
if(component.isDraft||!component.assets.some(a=>a.name==='agent-rootfs.zip'&&a.size===androidSeed.bytes)||!component.assets.some(a=>a.name==='android-agent.json'))throw Error('Publish verified Android component assets before the app');
const descriptorResponse=await fetch(androidSeed.url.replace(/agent-rootfs.zip$/,'android-agent.json'),{signal:AbortSignal.timeout(30000)});
if(!descriptorResponse.ok)throw Error('Android descriptor is not publicly downloadable');
const descriptor=await descriptorResponse.json();
if(descriptor.sha256!==androidSeed.sha256||descriptor.bytes!==androidSeed.bytes||descriptor.upstream!==androidSeed.upstream)throw Error('Public Android runtime differs from APK descriptor');
const runtimeResponse=await fetch(androidSeed.url,{method:'HEAD',signal:AbortSignal.timeout(30000)});
if(!runtimeResponse.ok||Number(runtimeResponse.headers.get('content-length'))!==androidSeed.bytes)throw Error('Android runtime download URL/size verification failed');
const updater=fs.readFileSync('release-assets/latest.yml','utf8');
const field=name=>updater.match(new RegExp('^'+name+':\\s*(.+)$','m'))?.[1].trim().replace(/^['"]|['"]$/g,'');
if(field('version')!==version||field('path')!==path.basename(desktop[0]))throw Error('Updater version/path mismatch');
const hash=crypto.createHash('sha512').update(fs.readFileSync(desktop[0])).digest('base64');
if(field('sha512')!==hash)throw Error('Updater installer hash mismatch');
if(installation.installerSha256.toLowerCase()!==crypto.createHash('sha256').update(fs.readFileSync(desktop[0])).digest('hex'))throw Error('Published installer is not the one tested through a real upgrade');
const sdk=process.env.ANDROID_HOME??process.env.ANDROID_SDK_ROOT;
if(!sdk)throw Error('Android SDK required for signature verification');
const buildTools=path.join(sdk,'build-tools');
const tools=fs.readdirSync(buildTools).filter(name=>/^\d+(\.\d+)+$/.test(name)).sort((a,b)=>a==='35.0.0'?-1:b==='35.0.0'?1:b.localeCompare(a,undefined,{numeric:true})).map(name=>path.join(buildTools,name)).find(dir=>fs.existsSync(path.join(dir,'apksigner')));
if(!tools)throw Error('Android signing verification tools missing');
call('gh',['release','download','v2.4.4','-p','app-release.apk','-D','previous-android']);
console.log('APK_VERIFIER',tools);
const certificate=file=>{
 const output=call(path.join(tools,'apksigner'),['verify','--print-certs',file]);
 const digest=output.match(/Signer #1 certificate SHA-256 digest:\s*([a-f0-9]{64})\b/i)?.[1]?.toLowerCase();
 if(!digest)throw Error('APK certificate output was not recognized: '+output.slice(0,1200));
 console.log('APK_CERTIFICATE',file,digest);
 return digest;
};
const signingHash=certificate(apk);
if(!signingHash||signingHash!==certificate('previous-android/app-release.apk'))throw Error('APK signing key changed; in-place upgrade would fail');
const badging=file=>call(path.join(tools,'aapt'),['dump','badging',file]);
const current=badging(apk),previous=badging('previous-android/app-release.apk');
const code=text=>Number(text.match(/versionCode='(\d+)'/)?.[1]);
if(!current.includes(`versionName='${version}'`)||!(code(current)>code(previous)))throw Error('APK version does not upgrade previous release');
const latest=call('gh',['api','repos/2786886095/novelai-image-desktop/releases/latest','--jq','.tag_name']);
if(!/^v\d+\.\d+\.\d+$/.test(latest)||latest===tag)throw Error('Missing distinct current Latest Android upgrade baseline');
if(latest!=='v2.4.4'){
 call('gh',['release','download',latest,'-p','app-release.apk','-D','latest-android']);
 const latestApk='latest-android/app-release.apk';
 if(certificate(latestApk)!==signingHash||!(code(current)>code(badging(latestApk))))
  throw Error('APK cannot upgrade the latest public Android release');
}
const existing=spawnSync('gh',['release','view',tag],{encoding:'utf8',timeout:30000});
if(existing.status===0)throw Error('Release already exists; do not overwrite it');
if(!/not found/i.test(existing.stderr??''))throw Error('Release existence check failed: '+existing.stderr);
const releaseNotes=fs.readFileSync('docs/RELEASE_NOTES.md','utf8');
if(waiveWindowsArtistGpuV286&&!releaseNotes.includes('Windows 画风迭代的本机 GPU 实测未验收'))throw Error('Release notes must disclose the untested Windows GPU scenarios');
// v2.9.2, v2.9.3, and v2.9.4 keep the precise untested scope in verification.json without a separate changelog bullet.
const publicNotesFile=(reviewedIosFolder||waiveWindowsArtistGpuV286||waiveWindowsArtistGpuV301||waiveWindowsArtistGpuV302||waiveWindowsArtistGpuV303||waiveWindowsArtistGpuV304||waiveWindowsArtistGpuV305)?'release-evidence/public-release-notes.md':'docs/RELEASE_NOTES.md';
if(waiveWindowsArtistGpuV286){
 const publicNotes=releaseNotes.replace(/^- Windows 画风迭代的本机 GPU 实测未验收[^\r\n]*(?:\r?\n|$)/m,'');
 if(publicNotes===releaseNotes)throw Error('Missing canonical Windows GPU waiver line');
 fs.writeFileSync(publicNotesFile,publicNotes,'utf8');
}
if((waiveWindowsArtistGpuV301||waiveWindowsArtistGpuV302||waiveWindowsArtistGpuV303||waiveWindowsArtistGpuV304||waiveWindowsArtistGpuV305)&&!reviewedIosFolder)fs.writeFileSync(publicNotesFile,releaseNotes+'\nWindows 画风迭代 GPU 长任务未实测。\n');
if(folderReview?.reason==='v320-folder-icon-hit-timeout'){
 if(version!=='3.2.0'||process.env.BUILD_RUN!=='46793931947'||process.env.MOBILE_RUN!=='46793936579')throw Error('Unexpected v3.2.0 package runs');
 fs.writeFileSync(publicNotesFile,releaseNotes+'\n- 本版验收例外：iOS 系统文件夹选择器显示命名框后，点击文件夹图标超过 10 秒；两次验收均失败，仅本版经维护者确认豁免，不计为通过。\n');
}
else if(standingPolicy && reviewedIosFolder) fs.writeFileSync(publicNotesFile,releaseNotes+'\n- iOS 系统文件夹命名框的 5 秒确认超时已按长期发行规则豁免。\n');
else if(reviewedIosFolder)fs.writeFileSync(publicNotesFile,releaseNotes+'\n### 验收例外\n- iOS 系统文件夹选择器：本次未在 5 秒内确认命名框可用，此项验收失败，经维护者同意不作为发行条件。其余 iOS 检查仍为必需。\n- Windows 画风迭代 GPU 长任务未实测。\n');
const waived = [];
if (waiveWindowsArtistGpu) {
  waived.push({platform:'windows', feature:'artist-iteration', scenarios:artistIterationScenarios, status:'not-tested'});
}
if (reviewedIosFolder) {
  waived.push({platform:'ios', feature:'output-management', scenarios:['folder-choice-history-link'], status:'failed-waived'});
}
const evidence={version,sha,...(nativeAttempts?{nativeAttempts}:{}),...(reviewedIosFolder?{folderReview}:{}),
 ...(waived.length ? {nativeRun, fullScopeCertified:false, waived} : {}),
 mobileTemplateAssets,releaseScopeId:featureParity.releaseScopeId,releasePlatforms:featureParity.platforms,releaseScopeSummary:featureParity.summary,supplementalArtifactPolicyId,supplementalArtifactPolicySha256,iosPackage:iosPackageReceipt,buildRun,desktopSourceSha:build.headSha,mobileRun,mobileSourceSha:mobile.headSha,signingHash,assets:files.map(file=>({name:path.basename(file),size:fs.statSync(file).size,sha256:crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex')}))};
fs.writeFileSync('release-assets/verification.json',JSON.stringify(evidence,null,2));
call('gh',['release','create',tag,...files,'release-assets/verification.json','--target',sha,'--draft','--title',`Langbai NovelAI Studio ${tag}`,'--notes-file',publicNotesFile]);
const draft=JSON.parse(call('gh',['release','view',tag,'--json','isDraft,assets']));
assertReleaseArtifactScope(draft.assets.map(asset=>asset.name),{version,withVerification:true});
if(!draft.isDraft||files.some(file=>!draft.assets.some(asset=>asset.name===path.basename(file)&&asset.size===fs.statSync(file).size)))throw Error('Draft asset verification failed');
call('gh',['release','edit',tag,'--draft=false','--latest']);
const published=JSON.parse(call('gh',['release','view',tag,'--json','isDraft,url,assets']));
assertReleaseArtifactScope(published.assets.map(asset=>asset.name),{version,withVerification:true});
if(published.isDraft||files.some(file=>!published.assets.some(asset=>asset.name===path.basename(file))))throw Error('Publication readback failed');
console.log('VERIFIED_RELEASE_PUBLISHED',published.url);
