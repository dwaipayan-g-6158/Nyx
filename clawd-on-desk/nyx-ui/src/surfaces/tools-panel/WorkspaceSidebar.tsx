import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { SourcesPanel } from "./SourcesPanel";
import { TasksPanel, type TasksPanelPort } from "./TasksPanel";

export function WorkspaceSidebar({
  tasks,
  chat,
  session,
  className = "",
}: {
  tasks: TasksPanelPort;
  chat: Parameters<typeof SourcesPanel>[0]["chat"];
  session: Parameters<typeof SourcesPanel>[0]["session"];
  className?: string;
}) {
  return (
    <aside aria-label="Workspace" className={"flex min-h-0 flex-col bg-card " + className}>
      <Tabs defaultValue="tasks" className="flex min-h-0 flex-1 flex-col gap-0">
        <div className="px-3 pt-3 pb-2">
          <TabsList className="grid h-8 w-full grid-cols-2">
            <TabsTrigger value="tasks" className="text-xs">Tasks</TabsTrigger>
            <TabsTrigger value="sources" className="text-xs">Sources</TabsTrigger>
          </TabsList>
        </div>
        <TabsContent value="tasks" className="flex min-h-0 flex-1 flex-col">
          <TasksPanel tasks={tasks} />
        </TabsContent>
        <TabsContent value="sources" className="flex min-h-0 flex-1 flex-col">
          <SourcesPanel chat={chat} session={session} />
        </TabsContent>
      </Tabs>
    </aside>
  );
}
