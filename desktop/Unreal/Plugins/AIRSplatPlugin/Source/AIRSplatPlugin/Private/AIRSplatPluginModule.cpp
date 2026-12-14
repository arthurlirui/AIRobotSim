// AIRSplatPlugin 模块入口与路由子系统骨架实现。
// D1 阶段在 CARLA 1.0（UE 5.8）构建中编译验证（docs/ue-desktop-design.md §10 D0-1）。

#include "AIRSplatRouterSubsystem.h"
#include "Engine/World.h"

DEFINE_LOG_CATEGORY_STATIC(LogAIRSplat, Log, All);

void UAIRSplatRouterSubsystem::Initialize(FSubsystemCollectionBase& Collection)
{
	Super::Initialize(Collection);
	UE_LOG(LogAIRSplat, Log,
	       TEXT("AIRSplatRouter initialized (no backends yet — D1 wires LCC4Unreal / open-source / mesh fallback)"));
}

void UAIRSplatRouterSubsystem::Deinitialize()
{
	Backends.Reset();
	Super::Deinitialize();
}

void UAIRSplatRouterSubsystem::RegisterBackend(TScriptInterface<IAIRSplatBackend> Backend)
{
	if (!Backend.GetInterface())
	{
		return;
	}
	const FName Name = Backend->GetBackendName();
	UnregisterBackend(Name);
	Backends.Add(Backend);
	UE_LOG(LogAIRSplat, Log, TEXT("Registered splat backend '%s' (%d format(s))"),
	       *Name.ToString(), Backend->GetCapabilities().SupportedFormats.Num());
}

void UAIRSplatRouterSubsystem::UnregisterBackend(FName BackendName)
{
	Backends.RemoveAll([BackendName](const TScriptInterface<IAIRSplatBackend>& B)
	{
		return B.GetInterface() && B->GetBackendName() == BackendName;
	});
}

TScriptInterface<IAIRSplatBackend> UAIRSplatRouterSubsystem::Route(
	const FAIRSplatSource& Source) const
{
	// 三级路由：格式 → 规模 → 能力（docs/ue-desktop-design.md §4.2）。
	const FString Ext = Source.GetExtension();
	TScriptInterface<IAIRSplatBackend> Best;
	for (const TScriptInterface<IAIRSplatBackend>& B : Backends)
	{
		const FAIRSplatCapabilities Caps = B->GetCapabilities();
		if (!Caps.SupportsFormat(Ext))
		{
			continue; // 第 1 级：格式
		}
		// 第 2 级（规模）与第 3 级（能力）在 D1 接入真实后端后细化打分；
		// 骨架阶段取首个匹配，保证管线形状先成立。
		Best = B;
		break;
	}
	return Best;
}

AActor* UAIRSplatRouterSubsystem::SpawnFromSource(const FAIRSplatSource& Source)
{
	TScriptInterface<IAIRSplatBackend> Backend = Route(Source);
	if (!Backend.GetInterface())
	{
		UE_LOG(LogAIRSplat, Warning,
		       TEXT("No splat backend supports format '%s' — falling back to mesh pipeline (kernel GaussianMeshExtractor)"),
		       *Source.GetExtension());
		return nullptr;
	}
	return Backend->SpawnActor(Source);
}

FString UAIRSplatRouterSubsystem::DescribeBackends() const
{
	TArray<FString> Lines;
	for (const TScriptInterface<IAIRSplatBackend>& B : Backends)
	{
		const FAIRSplatCapabilities C = B->GetCapabilities();
		Lines.Add(FString::Printf(TEXT("%s: formats=[%s] depth=%d collision=%d lod=%d"),
		                          *B->GetBackendName().ToString(),
		                          *FString::Join(C.SupportedFormats, TEXT(",")),
		                          C.bDepthOutput, C.bCollisionMesh, C.bLodStreaming));
	}
	return FString::Join(Lines, TEXT("\n"));
}

void UAIRSplatRouterSubsystem::Tick(float /*DeltaTime*/)
{
	// 骨架阶段无逐帧工作；D1 在此驱动加载动画 / LoD 体积框调度。
}

TStatId UAIRSplatRouterSubsystem::GetStatId() const
{
	RETURN_QUICK_DECLARE_CYCLE_STAT(UAIRSplatRouterSubsystem, STATGROUP_Tickables);
}

IMPLEMENT_PRIMARY_GAME_MODULE(FDefaultModuleImpl, AIRSplatPlugin, "AIRSplatPlugin");
