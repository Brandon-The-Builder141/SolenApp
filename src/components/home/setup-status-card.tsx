import type { LucideIcon } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";

export interface SetupStatusCardProps {
  title: string;
  description: string;
  ready: boolean;
  vars: string[];
  icon: LucideIcon;
}

/**
 * Honest setup state. Shows exactly which environment variables a
 * connection needs, or confirms the connection is ready.
 */
export function SetupStatusCard({
  title,
  description,
  ready,
  vars,
  icon: Icon,
}: SetupStatusCardProps) {
  return (
    <Card className="flex flex-col">
      <CardHeader>
        <div className="flex items-start justify-between gap-3">
          <CardTitle className="flex items-center gap-2 text-base">
            <Icon className="size-4 text-muted-foreground" />
            {title}
          </CardTitle>
          <Badge variant={ready ? "default" : "outline"}>
            {ready ? "Configured" : "Needs setup"}
          </Badge>
        </div>
        <CardDescription>{description}</CardDescription>
      </CardHeader>
      <CardContent className="mt-auto">
        {ready ? (
          <p className="text-sm text-muted-foreground">Ready to use.</p>
        ) : (
          <ul className="space-y-1 text-sm text-muted-foreground">
            {vars.map((name) => (
              <li key={name} className="font-mono text-xs">
                {name}
              </li>
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}