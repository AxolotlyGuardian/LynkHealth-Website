import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { adminFetch } from "@/lib/admin-auth";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Users, Clock, TrendingUp, BarChart3 } from "lucide-react";

interface StaffScore {
  staffName: string;
  totalMinutes: number;
  billableMinutes: number;
  nonBillableMinutes: number;
  sessionCount: number;
  billablePercent: number;
}

function getMonthOptions() {
  const options = [];
  const now = new Date();
  for (let i = 0; i < 12; i++) {
    const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
    const value = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
    const label = d.toLocaleString("en-US", { month: "long", year: "numeric" });
    options.push({ value, label });
  }
  return options;
}

function formatHoursMinutes(totalMinutes: number) {
  const hours = Math.floor(totalMinutes / 60);
  const mins = totalMinutes % 60;
  if (hours === 0) return `${mins}m`;
  return `${hours}h ${mins}m`;
}

export default function StaffingScorecard() {
  const now = new Date();
  const [monthYear, setMonthYear] = useState(
    `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`
  );
  const monthOptions = getMonthOptions();

  const { data: scorecard = [], isLoading } = useQuery<StaffScore[]>({
    queryKey: ["/api/clinical/staffing-scorecard", monthYear],
    queryFn: async () => {
      const res = await adminFetch(`/api/clinical/staffing-scorecard?monthYear=${monthYear}`);
      if (!res.ok) return [];
      return res.json();
    },
  });

  const totalBillable = scorecard.reduce((sum, s) => sum + s.billableMinutes, 0);
  const totalNonBillable = scorecard.reduce((sum, s) => sum + s.nonBillableMinutes, 0);
  const totalMinutes = scorecard.reduce((sum, s) => sum + s.totalMinutes, 0);
  const totalSessions = scorecard.reduce((sum, s) => sum + s.sessionCount, 0);
  const overallBillablePct = totalMinutes > 0 ? Math.round((totalBillable / totalMinutes) * 100) : 0;

  return (
    <Card>
      <CardHeader className="pb-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <BarChart3 className="w-5 h-5 text-slate-600" />
            <CardTitle className="text-lg">Staffing Scorecard</CardTitle>
          </div>
          <Select value={monthYear} onValueChange={setMonthYear}>
            <SelectTrigger className="w-48 h-8 text-sm">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {monthOptions.map(opt => (
                <SelectItem key={opt.value} value={opt.value}>{opt.label}</SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
          <div className="bg-slate-50 rounded-lg p-3 text-center">
            <Users className="w-4 h-4 text-slate-500 mx-auto mb-1" />
            <p className="text-lg font-bold text-slate-900">{scorecard.length}</p>
            <p className="text-xs text-slate-500">Staff Members</p>
          </div>
          <div className="bg-green-50 rounded-lg p-3 text-center">
            <Clock className="w-4 h-4 text-green-600 mx-auto mb-1" />
            <p className="text-lg font-bold text-green-700">{formatHoursMinutes(totalBillable)}</p>
            <p className="text-xs text-green-600">Billable Time</p>
          </div>
          <div className="bg-amber-50 rounded-lg p-3 text-center">
            <Clock className="w-4 h-4 text-amber-600 mx-auto mb-1" />
            <p className="text-lg font-bold text-amber-700">{formatHoursMinutes(totalNonBillable)}</p>
            <p className="text-xs text-amber-600">Non-Billable</p>
          </div>
          <div className="bg-blue-50 rounded-lg p-3 text-center">
            <TrendingUp className="w-4 h-4 text-blue-600 mx-auto mb-1" />
            <p className="text-lg font-bold text-blue-700">{overallBillablePct}%</p>
            <p className="text-xs text-blue-600">Billable Rate</p>
          </div>
        </div>

        {isLoading ? (
          <div className="flex items-center justify-center py-8">
            <div className="animate-spin rounded-full h-6 w-6 border-b-2 border-blue-600" />
          </div>
        ) : scorecard.length === 0 ? (
          <div className="text-center py-8 text-slate-500">
            <Users className="w-8 h-8 mx-auto mb-2 text-slate-300" />
            <p className="text-sm">No staffing data for this period</p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Staff Member</TableHead>
                  <TableHead className="text-right">Total Time</TableHead>
                  <TableHead className="text-right">Billable</TableHead>
                  <TableHead className="text-right">Non-Billable</TableHead>
                  <TableHead className="text-right">Sessions</TableHead>
                  <TableHead className="text-right">Billable %</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {scorecard.map((staff) => (
                  <TableRow key={staff.staffName}>
                    <TableCell className="font-medium">{staff.staffName || "Unknown"}</TableCell>
                    <TableCell className="text-right">{formatHoursMinutes(staff.totalMinutes)}</TableCell>
                    <TableCell className="text-right text-green-700">{formatHoursMinutes(staff.billableMinutes)}</TableCell>
                    <TableCell className="text-right text-amber-700">{formatHoursMinutes(staff.nonBillableMinutes)}</TableCell>
                    <TableCell className="text-right">{staff.sessionCount}</TableCell>
                    <TableCell className="text-right">
                      <div className="flex items-center justify-end gap-2">
                        <div className="w-12 bg-slate-100 rounded-full h-1.5">
                          <div
                            className={`h-1.5 rounded-full ${
                              staff.billablePercent >= 70 ? "bg-green-500" : staff.billablePercent >= 50 ? "bg-amber-500" : "bg-red-400"
                            }`}
                            style={{ width: `${Math.min(100, staff.billablePercent)}%` }}
                          />
                        </div>
                        <Badge
                          className={`text-xs ${
                            staff.billablePercent >= 70
                              ? "bg-green-100 text-green-700"
                              : staff.billablePercent >= 50
                                ? "bg-amber-100 text-amber-700"
                                : "bg-red-100 text-red-700"
                          }`}
                        >
                          {staff.billablePercent}%
                        </Badge>
                      </div>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
