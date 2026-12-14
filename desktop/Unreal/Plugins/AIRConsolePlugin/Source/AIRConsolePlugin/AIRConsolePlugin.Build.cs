using UnrealBuildTool;

public class AIRConsolePlugin : ModuleRules
{
	public AIRConsolePlugin(ReadOnlyTargetRules Target) : base(Target)
	{
		PCHUsage = ModuleRules.PCHUsageMode.UseExplicitOrSharedPCHs;

		PublicDependencyModuleNames.AddRange(new string[]
		{
			"Core",
			"CoreUObject",
			"Engine",
			"Sockets",
			"Networking",
			"Slate",
			"SlateCore",
			"UMG",
			"InputCore"
		});
	}
}
