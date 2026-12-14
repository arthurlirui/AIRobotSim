// AIRRoboticsPlugin module skeleton — Phase D0 scaffold.
// Responsibility: URDF robot actors driven by kernel pose streams (joint_angles/foot_positions via AIRBridge). CARLA URDF Importer supplies SkeletalMeshes (D0-3 verifies availability).
// Build/compile validation happens in the CARLA 1.0 (UE 5.8) tree on the
// Linux box (docs/ue-desktop-design.md §10 D0-1); this file only pins the
// module entry point and log category.

#include "Modules/ModuleManager.h"

DEFINE_LOG_CATEGORY_STATIC(LogAIRRoboticsPlugin, Log, All);

class FAIRRoboticsPluginModule : public IModuleInterface
{
public:
	virtual void StartupModule() override
	{
		UE_LOG(LogAIRRoboticsPlugin, Log, TEXT("AIRRoboticsPlugin started (D0 skeleton)"));
	}

	virtual void ShutdownModule() override
	{
		UE_LOG(LogAIRRoboticsPlugin, Log, TEXT("AIRRoboticsPlugin shut down"));
	}
};

IMPLEMENT_MODULE(FAIRRoboticsPluginModule, AIRRoboticsPlugin)
