import 'dart:async';
import 'dart:io';
import 'dart:typed_data';
import 'package:flutter_test/flutter_test.dart';
import 'package:image/image.dart' as im;
import 'package:novelai_mobile/models/nai_models.dart';
import 'package:novelai_mobile/services/nai_api.dart';
import 'package:novelai_mobile/services/generation_scope.dart';
import 'package:novelai_mobile/services/nai_stream.dart';
import 'package:novelai_mobile/services/storage.dart';
import 'package:novelai_mobile/services/unified_storage.dart';
import 'package:novelai_mobile/images/image_processing.dart';
import 'package:path_provider_platform_interface/path_provider_platform_interface.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'inpaint_vibe_regression_test.dart' show ProbeApp,Paths,account;
import 'accounttests/accounts_test.dart' show memoryVault;

class ControlledApi extends NaiApi {
  final reading=Completer<void>(),allowQuote=Completer<void>();
  final submitted=Completer<void>(),allowResult=Completer<void>();
  int posts=0;
  bool delayPreflight=false;
  final preflight=Completer<void>(), releasePreflight=Completer<void>();
  final Uint8List image;
  ControlledApi(this.image);
  @override Future<AccountSummary> fetchAccount(String token,AppSettings settings) async {
    if(!reading.isCompleted)reading.complete(); await allowQuote.future;return account;
  }
  @override Future<(List<Uint8List>,int,String)> inpaint(String token,AppSettings settings,GenerateParams params,
    Uint8List bytes, Uint8List mask,String model,int width,int height,double strength,double noise,{
    GenerateExtras? extras, ({int x,int y,int width,int height})? region}) async {posts++;return ([image],1,model);}
  @override Future<int?> requestOfficialGenerationPrice(String token,AppSettings settings,GenerateParams params) async=>null;
  @override Future<(List<Uint8List>,int)> generate(String token,AppSettings settings,GenerateParams params,GenerateExtras extras,
      {void Function(NaiGenerationPreview)? onPreview}) async {
    if(delayPreflight){preflight.complete();await releasePreflight.future;GenerationScope.current?.check();}
    posts++; return ([image],1);
  }
  @override Future<(List<Uint8List>,int)> img2img(String token,AppSettings settings,GenerateParams params,
      GenerateExtras extras,Uint8List bytes,I2IParams i2i) async {
    posts++; if(!submitted.isCompleted)submitted.complete();await allowResult.future;return ([image],1);
  }
}
class GatedStorage extends Storage {
  final tokenGate=Completer<void>();
  @override Future<String?> getToken() async {await tokenGate.future;return 'fixture';}
}
void main(){
  TestWidgetsFlutterBinding.ensureInitialized();
  late Directory root;late ControlledApi api;late ProbeApp app;late GatedStorage storage;
  setUp(() async {
    root=await Directory.systemTemp.createTemp('eleven-mobile-');
    PathProviderPlatform.instance=Paths(root.path);SharedPreferences.setMockInitialValues({});
    FlutterSecureStorage.setMockInitialValues({});UnifiedStorage.active=null;
    final png=Uint8List.fromList(im.encodePng(im.Image(width:64,height:64)));
    final file=File('${root.path}/source.png')..writeAsBytesSync(png);
    api=ControlledApi(png);storage=GatedStorage();
    app=ProbeApp(await memoryVault(legacy:'fixture'),api,storage)
      ..settings=AppSettings(saveToGallery:false,proxyMode:'direct')
      ..params=GenerateParams(model:'nai-diffusion-4-5-full',positivePrompt:'scene',width:64,height:64)
      ..workbenchImage=WorkingImage(filePath:file.path,width:64,height:64)..account=account..batchCount=3;
  });
  tearDown(()async {app.dispose();await root.delete(recursive:true);});
  for(final i2i in [false,true]){
    test('cancel during account/quote prevents paid submit i2i=$i2i',()async{
      storage.tokenGate.complete(); final run=i2i?app.generateI2I():app.generate();
      await api.reading.future; expect(app.preparingGeneration,true);
      app.cancelGeneration();api.allowQuote.complete();await run;
      expect(api.posts,0);expect(app.queueReservedAnlas,0);expect(app.busy,false);expect(app.generationQueueRunning,false);
    });
  }
  test('stop during transport preflight prevents the first paid write',() async {
    app.batchCount=1;api.delayPreflight=true;storage.tokenGate.complete();api.allowQuote.complete();
    final run=app.generate();await api.preflight.future;app.cancelGeneration();
    api.releasePreflight.complete();await run;expect(api.posts,0);expect(app.busy,false);
  });
  test('overlapping i2i taps before token resolves enter only one queue',() async {
    app.batchCount=1;api.allowQuote.complete();api.allowResult.complete();
    final runs=[app.generateI2I(),app.generateI2I()];storage.tokenGate.complete();
    await Future.wait(runs);expect(api.posts,1);expect(app.history,hasLength(1));
  });
  test('clear i2i during first image preserves it and skips all remaining images',()async {
    storage.tokenGate.complete();api.allowQuote.complete();
    final run=app.generateI2I();await api.submitted.future;app.clearPendingGenerationQueue();expect(app.queueProgress?.total,1);
    api.allowResult.complete();await run;
    expect(api.posts,1);expect(app.history,hasLength(1));expect(app.busy,false);
  });
  test('artist stop during credential read sends nothing',()async {
    final task=app.generateArtistLabTemporary(panelParams:app.params,panelExtras:GenerateExtras());
    app.cancelGeneration();storage.tokenGate.complete();await expectLater(task,throwsStateError);expect(api.posts,0);
  });
  test('replacing same-size source during inpaint quote cannot charge the old picture',()async {
    app.inpaintPositivePrompt='fixture';app.inpaintSourceMode='latest';storage.tokenGate.complete();
    final run=app.inpaint(api.image);await api.reading.future;
    app.workbenchImage=const WorkingImage(filePath:'other.png',width:64,height:64);
    api.allowQuote.complete();await run;expect(api.posts,0);expect(app.history,isEmpty);expect(app.busy,false);
  });
  test('switching source with same-sized images invalidates old mask',(){
    final displayed=app.workbenchImage!;
    const original=WorkingImage(filePath:'original.png',width:64,height:64);
    app.i2iOriginalImage=original;expect(app.inpaintInputImage,same(original));
    app.inpaintRegion=(x:0,y:0,width:16,height:16);
    app.setInpaintSourceMode('latest');expect(app.inpaintInputImage,same(displayed));expect(app.inpaintRegion,isNull);
  });
  test('focused patch changes only painted pixels even on a mixed alpha canvas',(){
    final source=im.Image(width:32,height:32,numChannels:4);
    for(final p in source){p.setRgba((p.x*67)%256,(p.y*93)%256,71,128);}
    final mask=im.Image(width:32,height:32,numChannels:4);
    for(var y=12;y<20;y++){
      for(var x=12;x<20;x++){mask.setPixelRgba(x,y,0,0,0,255);}
    }
    final prepared=prepareInpaintAssets(Uint8List.fromList(im.encodePng(source)),Uint8List.fromList(im.encodePng(mask)),
      region:(x:8,y:8,width:16,height:16));
    final patch=im.Image(width:prepared.width,height:prepared.height,numChannels:4);
    final out=im.decodePng(compositeInpaintResult(Uint8List.fromList(im.encodePng(patch)),prepared))!;
    for(final p in out){
      if(p.x>=12&&p.x<20&&p.y>=12&&p.y<20){expect(p.a,0);}
      else{final q=source.getPixel(p.x,p.y);expect([p.r,p.g,p.b,p.a],[q.r,q.g,q.b,q.a]);}
    }
  });
}
