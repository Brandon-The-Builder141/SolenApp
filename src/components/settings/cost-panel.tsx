"use client";

import { CircleDollarSign, RefreshCw } from "lucide-react";
import { FormEvent, useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

type CostPeriod = "today" | "week" | "month" | "all";

interface CostBreakdownEntry {
  provider: string;
  model: string;
  requests: number;
  promptTokens: number;
  completionTokens: number;
  totalTokens: number;
  costUsd: number | null;
}

interface CostSnapshot {
  period: CostPeriod;
  totalCostUsd: number;
  hasUnpricedUsage: boolean;
  totalTokens: number;
  requests: number;
  breakdown: CostBreakdownEntry[];
}

const PERIOD_LABELS: Record<CostPeriod, string> = {
  today: "Today",
  week: "Last 7 days",
  month: "Last 30 days",
  all: "All time",
};

function formatUsd(value: number) {
  return value < 0.01 && value > 0
    ? `$${value.toFixed(4)}`
    : `$${value.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

export function CostPanel() {
  const [period, setPeriod] = useState<CostPeriod>("today");
  const [snapshot, setSnapshot] = useState<CostSnapshot | null>(null);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [model, setModel] = useState("");
  const [inputPer1M, setInputPer1M] = useState("");
  const [outputPer1M, setOutputPer1M] = useState("");
  const [savingPricing, setSavingPricing] = useState(false);
  const [pricingNotice, setPricingNotice] = useState<string | null>(null);

  async function loadSnapshot(nextPeriod: CostPeriod) {
    setPending(true);
    setError(null);
    try {
      const response = await fetch(`/api/cost/snapshot?period=${nextPeriod}`, {
        cache: "no-store",
      });
      const data = (await response.json().catch(() => ({}))) as CostSnapshot & { error?: string };
      if (!response.ok) throw new Error(data.error ?? "Could not load usage.");
      setSnapshot(data);
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : "Could not load usage.");
    } finally {
      setPending(false);
    }
  }

  useEffect(() => {
    const timeout = window.setTimeout(() => void loadSnapshot(period), 0);
    return () => window.clearTimeout(timeout);
  }, [period]);

  async function submitPricing(event: FormEvent) {
    event.preventDefault();
    const input = Number(inputPer1M);
    const output = Number(outputPer1M);
    if (!model.trim() || !Number.isFinite(input) || !Number.isFinite(output)) {
      setPricingNotice("Enter a model name and two numbers.");
      return;
    }
    setSavingPricing(true);
    setPricingNotice(null);
    try {
      const response = await fetch("/api/cost/pricing", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ model: model.trim(), inputPer1M: input, outputPer1M: output }),
      });
      const data = (await response.json().catch(() => ({}))) as { error?: string };
      if (!response.ok) throw new Error(data.error ?? "Could not save pricing.");
      setPricingNotice(`Saved pricing for ${model.trim()}.`);
      setModel("");
      setInputPer1M("");
      setOutputPer1M("");
      await loadSnapshot(period);
    } catch (saveError) {
      setPricingNotice(saveError instanceof Error ? saveError.message : "Could not save pricing.");
    } finally {
      setSavingPricing(false);
    }
  }

  return (
    <Card>
      <CardHeader className="flex-row items-start justify-between gap-2 space-y-0">
        <div>
          <CardTitle className="flex items-center gap-2">
            <CircleDollarSign className="size-4" />
            Usage & cost
          </CardTitle>
          <CardDescription>
            Token usage is always tracked from real provider responses. Cost only shows for models
            you&apos;ve priced below &mdash; nothing is estimated or guessed.
          </CardDescription>
        </div>
        <Button variant="ghost" size="icon" onClick={() => void loadSnapshot(period)} disabled={pending}>
          <RefreshCw className={pending ? "size-4 animate-spin" : "size-4"} />
        </Button>
      </CardHeader>
      <CardContent className="space-y-4">
        <Select value={period} onValueChange={(value) => setPeriod(value as CostPeriod)}>
          <SelectTrigger className="w-full sm:w-56">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {(Object.keys(PERIOD_LABELS) as CostPeriod[]).map((key) => (
              <SelectItem key={key} value={key}>
                {PERIOD_LABELS[key]}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>

        {error && <p className="text-sm text-destructive">{error}</p>}

        {snapshot && (
          <div className="space-y-3">
            <div className="grid grid-cols-3 gap-3 text-sm">
              <div className="rounded-lg border border-border/60 p-3">
                <p className="text-xs text-muted-foreground">Cost ({PERIOD_LABELS[snapshot.period]})</p>
                <p className="text-lg font-semibold">{formatUsd(snapshot.totalCostUsd)}</p>
                {snapshot.hasUnpricedUsage && (
                  <p className="text-xs text-muted-foreground">+ unpriced usage below</p>
                )}
              </div>
              <div className="rounded-lg border border-border/60 p-3">
                <p className="text-xs text-muted-foreground">Requests</p>
                <p className="text-lg font-semibold">{snapshot.requests}</p>
              </div>
              <div className="rounded-lg border border-border/60 p-3">
                <p className="text-xs text-muted-foreground">Tokens</p>
                <p className="text-lg font-semibold">{snapshot.totalTokens.toLocaleString()}</p>
              </div>
            </div>

            {snapshot.breakdown.length > 0 ? (
              <div className="space-y-2">
                {snapshot.breakdown.map((entry) => (
                  <div
                    key={`${entry.provider}:${entry.model}`}
                    className="flex items-center justify-between rounded-lg border border-border/60 px-3 py-2 text-sm"
                  >
                    <div>
                      <p className="font-medium">{entry.model}</p>
                      <p className="text-xs text-muted-foreground">
                        {entry.provider} &middot; {entry.requests} request
                        {entry.requests === 1 ? "" : "s"} &middot; {entry.totalTokens.toLocaleString()}{" "}
                        tokens
                      </p>
                    </div>
                    <p className="font-medium">
                      {entry.costUsd === null ? "Unpriced" : formatUsd(entry.costUsd)}
                    </p>
                  </div>
                ))}
              </div>
            ) : (
              <p className="text-sm text-muted-foreground">No usage recorded for this period.</p>
            )}
          </div>
        )}

        <form onSubmit={submitPricing} className="space-y-3 border-t border-border/60 pt-4">
          <p className="text-sm font-medium">Set pricing for a model</p>
          <p className="text-xs text-muted-foreground">
            Dollars per 1 million tokens. Use the exact model name shown above.
          </p>
          <div className="grid gap-3 sm:grid-cols-3">
            <div className="space-y-1.5">
              <Label htmlFor="cost-model">Model</Label>
              <Input
                id="cost-model"
                value={model}
                onChange={(event) => setModel(event.target.value)}
                placeholder="gpt-5.6-terra"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="cost-input">Input $ / 1M</Label>
              <Input
                id="cost-input"
                inputMode="decimal"
                value={inputPer1M}
                onChange={(event) => setInputPer1M(event.target.value)}
                placeholder="2.50"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="cost-output">Output $ / 1M</Label>
              <Input
                id="cost-output"
                inputMode="decimal"
                value={outputPer1M}
                onChange={(event) => setOutputPer1M(event.target.value)}
                placeholder="10.00"
              />
            </div>
          </div>
          <Button type="submit" disabled={savingPricing}>
            Save pricing
          </Button>
          {pricingNotice && <p className="text-sm text-muted-foreground">{pricingNotice}</p>}
        </form>
      </CardContent>
    </Card>
  );
}
