import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { Search, Calendar, Users } from "lucide-react";
import { PublicLayout } from "../../components/layout/PublicLayout";
import { Card } from "../../components/ui/Card";
import { Input } from "../../components/ui/Input";
import { Select } from "../../components/ui/Select";
import { Badge } from "../../components/ui/Badge";
import { Button } from "../../components/ui/Button";
import { Skeleton } from "../../components/ui/Skeleton";
import { EmptyState } from "../../components/ui/EmptyState";
import { apiFetch } from "../../lib/api-client";

interface CompetitionItem {
  id: string;
  title: string;
  slug: string;
  shortSummary?: string | null;
  category?: string | null;
  skillLevel: string;
  format: string;
  status: string;
  registrationEnd?: string | null;
  submissionDeadline?: string | null;
  company?: {
    id: string;
    name: string;
    slug: string;
  };
}

export function CompetitionsPage() {
  const [items, setItems] = useState<CompetitionItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [skillLevel, setSkillLevel] = useState("");
  const [format, setFormat] = useState("");
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    const params = new URLSearchParams();
    params.set("page", String(page));
    params.set("limit", "12");
    if (search.trim()) params.set("search", search.trim());
    if (skillLevel) params.set("skillLevel", skillLevel);
    if (format) params.set("format", format);

    apiFetch<{
      competitions?: CompetitionItem[];
      items?: CompetitionItem[];
      pagination?: { totalPages?: number };
    }>(`/api/v1/competitions?${params.toString()}`)
      .then((res) => {
        if (cancelled) return;
        setItems(res.competitions ?? res.items ?? []);
        setTotalPages(res.pagination?.totalPages ?? 1);
      })
      .catch(() => {
        if (!cancelled) setItems([]);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [search, skillLevel, format, page]);

  return (
    <PublicLayout>
      <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6 lg:px-8">
        <div className="mb-8">
          <h1 className="font-heading text-3xl font-bold">Discover Competitions</h1>
          <p className="mt-1 text-sm text-[var(--text-secondary)]">
            Browse published competitions open for registration and building.
          </p>
        </div>

        <Card className="mb-8">
          <div className="grid gap-4 sm:grid-cols-4">
            <div className="sm:col-span-2">
              <Input
                label="Search"
                placeholder="Search by title or topic..."
                value={search}
                onChange={(e) => {
                  setPage(1);
                  setSearch(e.target.value);
                }}
              />
            </div>
            <Select
              label="Skill Level"
              value={skillLevel}
              onChange={(e) => {
                setPage(1);
                setSkillLevel(e.target.value);
              }}
            >
              <option value="">All Levels</option>
              <option value="BEGINNER">Beginner</option>
              <option value="INTERMEDIATE">Intermediate</option>
              <option value="ADVANCED">Advanced</option>
            </Select>
            <Select
              label="Format"
              value={format}
              onChange={(e) => {
                setPage(1);
                setFormat(e.target.value);
              }}
            >
              <option value="">All Formats</option>
              <option value="SOLO">Solo</option>
              <option value="TEAM">Team</option>
            </Select>
          </div>
        </Card>

        {loading ? (
          <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
            {[1, 2, 3, 4, 5, 6].map((n) => (
              <Card key={n} className="space-y-3">
                <Skeleton className="h-5 w-24" />
                <Skeleton className="h-6 w-3/4" />
                <Skeleton className="h-12 w-full" />
              </Card>
            ))}
          </div>
        ) : items.length === 0 ? (
          <EmptyState
            icon={<Search className="h-8 w-8" />}
            title="No competitions found"
            description="Try adjusting your search or filter criteria."
          />
        ) : (
          <>
            <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
              {items.map((comp) => (
                <Card key={comp.id} className="flex flex-col justify-between gap-4">
                  <div>
                    <div className="mb-3 flex flex-wrap items-center gap-2">
                      <Badge variant="primary">{comp.format}</Badge>
                      <Badge variant="info">{comp.skillLevel}</Badge>
                      <Badge>{comp.status}</Badge>
                    </div>
                    <h2 className="font-heading text-lg font-bold text-[var(--text-primary)]">
                      {comp.title}
                    </h2>
                    {comp.company?.name && (
                      <p className="mt-0.5 text-xs font-medium text-[var(--text-muted)]">
                        Hosted by {comp.company.name}
                      </p>
                    )}
                    <p className="mt-2 line-clamp-3 text-sm text-[var(--text-secondary)]">
                      {comp.shortSummary || "Compete and showcase your solution."}
                    </p>
                  </div>

                  <div className="space-y-3 border-t border-[var(--border-default)] pt-3">
                    <div className="flex items-center justify-between text-xs text-[var(--text-muted)]">
                      <span className="inline-flex items-center gap-1">
                        <Users className="h-3.5 w-3.5" />
                        {comp.format}
                      </span>
                      {comp.submissionDeadline && (
                        <span className="inline-flex items-center gap-1">
                          <Calendar className="h-3.5 w-3.5" />
                          Due {new Date(comp.submissionDeadline).toLocaleDateString()}
                        </span>
                      )}
                    </div>
                    <Link to={`/competitions/${comp.id}`} className="block">
                      <Button variant="outline" className="w-full" size="sm">
                        View Details
                      </Button>
                    </Link>
                  </div>
                </Card>
              ))}
            </div>

            {totalPages > 1 && (
              <div className="mt-8 flex items-center justify-center gap-3">
                <Button
                  size="sm"
                  variant="outline"
                  disabled={page <= 1}
                  onClick={() => setPage((p) => p - 1)}
                >
                  Previous
                </Button>
                <span className="text-sm text-[var(--text-secondary)]">
                  Page {page} of {totalPages}
                </span>
                <Button
                  size="sm"
                  variant="outline"
                  disabled={page >= totalPages}
                  onClick={() => setPage((p) => p + 1)}
                >
                  Next
                </Button>
              </div>
            )}
          </>
        )}
      </div>
    </PublicLayout>
  );
}
