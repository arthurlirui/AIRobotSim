// AIRSplatPlugin — 数据源与能力描述类型
// 设计文档：docs/ue-desktop-design.md §4.2

#pragma once

#include "CoreMinimal.h"
#include "AIRSplatTypes.generated.h"

/** 渲染后端能力声明。 */
USTRUCT(BlueprintType)
struct AIRSPLATPLUGIN_API FAIRSplatCapabilities
{
	GENERATED_BODY()

	/** 支持的数据格式扩展名（小写，无点）：{"lcc2","ply","spz","sog",...} */
	UPROPERTY(EditAnywhere, BlueprintReadOnly, Category = "AIRSplat")
	TArray<FString> SupportedFormats;

	/** 宣称的可承载高斯点数规模（0 = 未声明）。 */
	UPROPERTY(EditAnywhere, BlueprintReadOnly, Category = "AIRSplat")
	int64 MaxGaussians = 0;

	/** 是否输出深度（参与场景遮挡 / 传感器成像第一层近似）。 */
	UPROPERTY(EditAnywhere, BlueprintReadOnly, Category = "AIRSplat")
	bool bDepthOutput = false;

	/** 是否可生成 UE 原生碰撞网格（LCC 专业版 PLY/SPZ/SOG）。 */
	UPROPERTY(EditAnywhere, BlueprintReadOnly, Category = "AIRSplat")
	bool bCollisionMesh = false;

	/** 是否支持重打光。 */
	UPROPERTY(EditAnywhere, BlueprintReadOnly, Category = "AIRSplat")
	bool bRelighting = false;

	/** 是否支持流式 LoD（城市级大场景）。 */
	UPROPERTY(EditAnywhere, BlueprintReadOnly, Category = "AIRSplat")
	bool bLodStreaming = false;

	bool SupportsFormat(const FString& InExtension) const
	{
		return SupportedFormats.Contains(InExtension.ToLower());
	}
};

/** 3DGS 数据源描述——与渲染后端解耦，路由层按格式选择后端。 */
USTRUCT(BlueprintType)
struct AIRSPLATPLUGIN_API FAIRSplatSource
{
	GENERATED_BODY()

	/** 数据文件绝对路径（.lcc2/.lcc/.ply/.spz/.sog）。 */
	UPROPERTY(EditAnywhere, BlueprintReadOnly, Category = "AIRSplat")
	FString FilePath;

	/** 世界变换（LCC 数据 Z-up 右手系，UE Z-up 左手系，通常无需额外处理；
	 *  Y-up PLY 需绕 X 轴旋转 90°，与内核 gs_ply.py 的 up 轴识别对齐）。 */
	UPROPERTY(EditAnywhere, BlueprintReadOnly, Category = "AIRSplat")
	FTransform Transform = FTransform::Identity;

	/** 裁剪框（本地空间，可选；LCC 免费版 50 个）。 */
	UPROPERTY(EditAnywhere, BlueprintReadOnly, Category = "AIRSplat")
	TArray<FBox> ClipVolumes;

	/** 加载体积框（只加载区域内的数据，城市级按需加载用）。 */
	UPROPERTY(EditAnywhere, BlueprintReadOnly, Category = "AIRSplat")
	FBox LoadVolume = FBox(ForceInit);

	/** 从路径推断格式扩展名（小写）。 */
	FString GetExtension() const
	{
		int32 DotPos;
		if (FilePath.FindLastChar(TEXT('.'), DotPos))
		{
			return FilePath.RightChop(DotPos + 1).ToLower();
		}
		return FString();
	}
};
