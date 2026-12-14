// AIRBridgePlugin module skeleton — Phase D0 scaffold.
// Responsibility: Kernel<->UE frame sync over AIRBridge proto (desktop/proto/airsim_bridge.proto). Frame authority stays in the Python kernel; UE applies poses per frame.
// Build/compile validation happens in the CARLA 1.0 (UE 5.8) tree on the
// Linux box (docs/ue-desktop-design.md §10 D0-1); this file only pins the
// module entry point and log category.

#include "Modules/ModuleManager.h"

DEFINE_LOG_CATEGORY_STATIC(LogAIRBridgePlugin, Log, All);

class FAIRBridgePluginModule : public IModuleInterface
{
public:
	virtual void StartupModule() override
	{
		UE_LOG(LogAIRBridgePlugin, Log, TEXT("AIRBridgePlugin started (D0 skeleton)"));
	}

	virtual void ShutdownModule() override
	{
		UE_LOG(LogAIRBridgePlugin, Log, TEXT("AIRBridgePlugin shut down"));
	}
};

IMPLEMENT_MODULE(FAIRBridgePluginModule, AIRBridgePlugin)
