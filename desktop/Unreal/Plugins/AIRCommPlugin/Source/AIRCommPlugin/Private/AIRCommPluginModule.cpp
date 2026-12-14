// AIRCommPlugin module skeleton — Phase D0 scaffold.
// Responsibility: Comm-link / RF-coverage visualization fed by kernel comm/ module. Physical channel models stay in comm/; UE only renders and optionally accelerates batch LOS queries.
// Build/compile validation happens in the CARLA 1.0 (UE 5.8) tree on the
// Linux box (docs/ue-desktop-design.md §10 D0-1); this file only pins the
// module entry point and log category.

#include "Modules/ModuleManager.h"

DEFINE_LOG_CATEGORY_STATIC(LogAIRCommPlugin, Log, All);

class FAIRCommPluginModule : public IModuleInterface
{
public:
	virtual void StartupModule() override
	{
		UE_LOG(LogAIRCommPlugin, Log, TEXT("AIRCommPlugin started (D0 skeleton)"));
	}

	virtual void ShutdownModule() override
	{
		UE_LOG(LogAIRCommPlugin, Log, TEXT("AIRCommPlugin shut down"));
	}
};

IMPLEMENT_MODULE(FAIRCommPluginModule, AIRCommPlugin)
