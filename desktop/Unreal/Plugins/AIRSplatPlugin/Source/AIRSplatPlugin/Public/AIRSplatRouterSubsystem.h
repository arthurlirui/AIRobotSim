// AIRSplatRouter — 后端注册与 格式→规模→能力 三级路由子系统
// 设计文档：docs/ue-desktop-design.md §4.2 / §4.4

#pragma once

#include "CoreMinimal.h"
#include "Subsystems/WorldSubsystem.h"
#include "IAIRSplatBackend.h"
#include "AIRSplatRouterSubsystem.generated.h"

/**
 * 3DGS 渲染后端路由器：同一关卡内多后端共存（LCC 亿级街区 +
 * 开源插件中小场景 + Mesh 降级块），按数据源逐个选择后端。
 *
 * 路由顺序（§4.2）：
 *   1. 格式——只有声明支持该扩展名的后端入池；
 *   2. 规模——数据源点数超过后端宣称规模时降档；
 *   3. 能力——需要深度/碰撞/LoD 时在剩余池里取能力最强者。
 */
UCLASS()
class AIRSPLATPLUGIN_API UAIRSplatRouterSubsystem : public UTickableWorldSubsystem
{
	GENERATED_BODY()

public:
	/** 注册渲染后端（插件模块启动时调用）。 */
	void RegisterBackend(TScriptInterface<IAIRSplatBackend> Backend);

	/** 注销后端（其生成的 Actor 由调用方负责清理）。 */
	void UnregisterBackend(FName BackendName);

	/** 为数据源选择后端并生成 Actor；无可用后端时返回 nullptr。 */
	AActor* SpawnFromSource(const FAIRSplatSource& Source);

	/** 调试：当前注册的后端与能力。 */
	FString DescribeBackends() const;

	// USubsystem
	virtual void Initialize(FSubsystemCollectionBase& Collection) override;
	virtual void Deinitialize() override;
	// FTickableGameObject
	virtual void Tick(float DeltaTime) override;
	virtual TStatId GetStatId() const override;

private:
	/** 按三级路由为数据源打分，返回最优后端（可能为空）。 */
	TScriptInterface<IAIRSplatBackend> Route(const FAIRSplatSource& Source) const;

	TArray<TScriptInterface<IAIRSplatBackend>> Backends;
};
