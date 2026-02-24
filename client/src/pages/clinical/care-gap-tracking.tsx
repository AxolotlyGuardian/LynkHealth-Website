import { useQuery } from "@tanstack/react-query";
import { adminFetch } from "@/lib/admin-auth";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { CheckCircle2, Clock, AlertCircle, Target } from "lucide-react";
import { MIPS_CARE_GAPS } from "@shared/mips-care-gaps";

interface CareGapStats {
  measures: {
    measureId: string;
    pending: number;
    inProgress: number;
    completed: number;
    total: number;
  }[];
  totalTasks: number;
  totalCompleted: number;
  overallClosureRate: number;
}

function getMeasureName(measureId: string): string {
  const measure = MIPS_CARE_GAPS.find(m => m.measureId === measureId);
  return measure?.title || measureId;
}

function getMeasureCategory(measureId: string): string {
  const measure = MIPS_CARE_GAPS.find(m => m.measureId === measureId);
  return measure?.category || "other";
}

function closureRateColor(rate: number) {
  if (rate >= 75) return "text-green-600";
  if (rate >= 40) return "text-amber-600";
  return "text-red-500";
}

function ClosureBar({ completed, inProgress, pending, total }: {
  completed: number; inProgress: number; pending: number; total: number;
}) {
  if (total === 0) return <div className="w-full h-2 bg-slate-100 rounded-full" />;
  const cPct = (completed / total) * 100;
  const iPct = (inProgress / total) * 100;
  const pPct = (pending / total) * 100;
  return (
    <div className="w-full h-2 rounded-full bg-slate-100 flex overflow-hidden">
      {cPct > 0 && <div className="bg-green-400 h-full" style={{ width: `${cPct}%` }} />}
      {iPct > 0 && <div className="bg-blue-400 h-full" style={{ width: `${iPct}%` }} />}
      {pPct > 0 && <div className="bg-slate-200 h-full" style={{ width: `${pPct}%` }} />}
    </div>
  );
}

const CATEGORY_ORDER = ["preventive", "screening", "chronic", "medication", "behavioral"];

const CATEGORY_LABELS: Record<string, string> = {
  preventive: "Preventive Care",
  screening: "Screening",
  chronic: "Chronic Disease",
  medication: "Medication Management",
  behavioral: "Behavioral Health",
  other: "Other",
};

export default function CareGapTracking() {
  const { data, isLoading, error } = useQuery<CareGapStats>({
    queryKey: ["/api/clinical/care-gap-stats"],
    queryFn: async () => {
      const res = await adminFetch("/api/clinical/care-gap-stats");
      if (!res.ok) throw new Error(await res.text());
      return res.json();
    },
  });

  if (isLoading) return <div className="p-8 text-slate-500 text-sm animate-pulse">Loading care gap data...</div>;
  if (error || !data) return <div className="p-8 text-red-500 text-sm">Failed to load care gap stats.</div>;

  const byCategory: Record<string, typeof data.measures> = {};
  for (const m of data.measures) {
    const cat = getMeasureCategory(m.measureId);
    if (!byCategory[cat]) byCategory[cat] = [];
    byCategory[cat].push(m);
  }

  const orderedCats = [
    ...CATEGORY_ORDER.filter(c => byCategory[c]),
    ...Object.keys(byCategory).filter(c => !CATEGORY_ORDER.includes(c)),
  ];

  return (
    <div className="p-6 space-y-6">
      <div className="flex items-center gap-2">
        <Target className="w-6 h-6 text-blue-600" />
        <div>
          <h1 className="text-xl font-bold text-slate-900">Care Gap Closure Tracking</h1>
          <p className="text-sm text-slate-500">Track MIPS care gap tasks created and closed across your patient panel</p>
        </div>
      </div>

      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        <Card>
          <CardContent className="p-4 flex items-start gap-3">
            <div className="p-2 rounded-lg bg-blue-50"><Target className="w-4 h-4 text-blue-600" /></div>
            <div>
              <p className="text-xs text-slate-500 uppercase tracking-wide">Total Tasks</p>
              <p className="text-2xl font-bold text-slate-900">{data.totalTasks}</p>
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4 flex items-start gap-3">
            <div className="p-2 rounded-lg bg-green-50"><CheckCircle2 className="w-4 h-4 text-green-600" /></div>
            <div>
              <p className="text-xs text-slate-500 uppercase tracking-wide">Completed</p>
              <p className="text-2xl font-bold text-slate-900">{data.totalCompleted}</p>
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4 flex items-start gap-3">
            <div className="p-2 rounded-lg bg-amber-50"><AlertCircle className="w-4 h-4 text-amber-600" /></div>
            <div>
              <p className="text-xs text-slate-500 uppercase tracking-wide">Open Tasks</p>
              <p className="text-2xl font-bold text-slate-900">{data.totalTasks - data.totalCompleted}</p>
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4 flex items-start gap-3">
            <div className="p-2 rounded-lg bg-purple-50"><Clock className="w-4 h-4 text-purple-600" /></div>
            <div>
              <p className="text-xs text-slate-500 uppercase tracking-wide">Closure Rate</p>
              <p className={`text-2xl font-bold ${closureRateColor(data.overallClosureRate)}`}>
                {data.overallClosureRate}%
              </p>
            </div>
          </CardContent>
        </Card>
      </div>

      {data.totalTasks === 0 ? (
        <Card className="border-dashed border-blue-200 bg-blue-50">
          <CardContent className="p-8 text-center">
            <Target className="w-10 h-10 text-blue-300 mx-auto mb-3" />
            <p className="text-base font-medium text-blue-700">No Care Gap Tasks Yet</p>
            <p className="text-sm text-blue-500 mt-1">
              Open a patient chart and use the "Create Task" button on care gap cards in the Care Management tab to start tracking.
            </p>
          </CardContent>
        </Card>
      ) : (
        <div className="space-y-4">
          <div className="flex items-center gap-4 text-xs text-slate-500">
            <span className="flex items-center gap-1.5"><span className="inline-block w-3 h-2 rounded bg-green-400" /> Completed</span>
            <span className="flex items-center gap-1.5"><span className="inline-block w-3 h-2 rounded bg-blue-400" /> In Progress</span>
            <span className="flex items-center gap-1.5"><span className="inline-block w-3 h-2 rounded bg-slate-200" /> Pending</span>
          </div>

          {orderedCats.map(cat => (
            <Card key={cat}>
              <CardHeader className="pb-2 pt-4 px-4">
                <CardTitle className="text-sm font-semibold text-slate-700">{CATEGORY_LABELS[cat] || cat}</CardTitle>
              </CardHeader>
              <CardContent className="px-4 pb-4">
                <div className="divide-y divide-slate-100">
                  <div className="grid grid-cols-12 text-[10px] font-medium text-slate-400 uppercase tracking-wide pb-1.5">
                    <span className="col-span-5">Measure</span>
                    <span className="col-span-2 text-center">Pending</span>
                    <span className="col-span-2 text-center">In Progress</span>
                    <span className="col-span-1 text-center">Done</span>
                    <span className="col-span-2 text-right">Closure %</span>
                  </div>
                  {byCategory[cat].map(m => {
                    const rate = m.total > 0 ? Math.round((m.completed / m.total) * 100) : 0;
                    return (
                      <div key={m.measureId} className="py-2.5">
                        <div className="grid grid-cols-12 items-center mb-1.5">
                          <div className="col-span-5">
                            <p className="text-xs font-medium text-slate-700">{getMeasureName(m.measureId)}</p>
                            <p className="text-[10px] text-slate-400 font-mono">{m.measureId}</p>
                          </div>
                          <span className="col-span-2 text-center text-sm font-mono text-slate-600">{m.pending}</span>
                          <span className="col-span-2 text-center text-sm font-mono text-blue-600">{m.inProgress}</span>
                          <span className="col-span-1 text-center text-sm font-mono text-green-600">{m.completed}</span>
                          <span className={`col-span-2 text-right text-sm font-bold ${closureRateColor(rate)}`}>{rate}%</span>
                        </div>
                        <ClosureBar
                          completed={m.completed}
                          inProgress={m.inProgress}
                          pending={m.pending}
                          total={m.total}
                        />
                      </div>
                    );
                  })}
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
