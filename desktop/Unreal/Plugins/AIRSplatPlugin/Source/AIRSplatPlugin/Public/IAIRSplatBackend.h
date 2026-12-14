// AIRSplatPlugin — 3DGS 多后端渲染抽象层
// 设计文档：docs/ue-desktop-design.md §4
// 几何权威在内核 citymap.citymap_api；渲染后端只负责"画"。

#pragma once

#include "CoreMinimal.h"
#include "UObject/Interface.h"
#include "AIRSplatTypes.h"
#include "IAIRSplatBackend.generated.h"

UINTERFACE(MinimalAPI, BlueprintType)
class UAIRSplatBackend : public UInterface
{
	GENERATED_BODY()
};

/**
 * 3DGS 渲染后端接口。实现者只负责渲染与（可选的）UE 原生碰撞，
 * 不承担实验指标类几何查询（碰撞/高度/LOS 一律走内核 citymap_api）。
 *
 * 目标后端（docs/ue-desktop-design.md §4.3）：
 *   - LCC4Unreal（XGRIDS）：lcc2/lcc/ply/spz/sog，亿级，深度输出，首选
 *   - 开源光栅化插件：ply 中小场景，可改性强
 *   - Mesh 降级：GaussianMeshExtractor 产物 StaticMesh，零插件兜底
 */
class AIRSPLATPLUGIN_API IAIRSplatBackend
{
	GENERATED_BODY()

public:
	/** 后端注册时声明的能力，Router 据此做 格式→规模→能力 三级路由。 */
	virtual FAIRSplatCapabilities GetCapabilities() const = 0;

	/** 人类可读的后端名（配置与日志用）。 */
	virtual FName GetBackendName() const = 0;

	/**
	 * 按数据源生成渲染 Actor。
	 * @param Source  数据源描述（路径/格式/变换/裁剪框）
	 * @return 生成的 Actor；后端不支持该格式时返回 nullptr。
	 */
	virtual AActor* SpawnActor(const FAIRSplatSource& Source) = 0;

	/** 激活/停用（Router 在切换后端时调用；停用后端保留 Actor 但不渲染）。 */
	virtual void SetActive(bool bActive) = 0;
};
