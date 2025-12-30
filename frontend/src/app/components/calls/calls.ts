import { CommonModule } from '@angular/common';
import { Component, DestroyRef, inject } from '@angular/core';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { FormControl, ReactiveFormsModule } from '@angular/forms';
import { CallsApiService } from '../../api/calls-api.service';
import {
  catchError,
  debounceTime,
  distinctUntilChanged,
  map,
  of,
  shareReplay,
  startWith,
  switchMap,
} from 'rxjs';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';

function asInt(v: string | null, fallback: number) {
  const n = Number(v);
  return Number.isFinite(n) && n > 0 ? n : fallback;
}
type PageBtn = { type: 'page'; key: string; value: number } | { type: 'dots'; key: string };

type QuickRange = 'today' | 'week' | 'month' | null;

function formatDate(d: Date): string {
  return d.toISOString().split('T')[0];
}

function getToday(): { from: string; to: string } {
  const now = new Date();
  const start = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const end = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 23, 59, 59);
  return { from: formatDate(start), to: formatDate(end) };
}

function getThisWeek(): { from: string; to: string } {
  const now = new Date();
  const day = now.getDay();
  const diff = day === 0 ? -6 : 1 - day;
  const monday = new Date(now.getFullYear(), now.getMonth(), now.getDate() + diff);
  const sunday = new Date(monday.getFullYear(), monday.getMonth(), monday.getDate() + 6);
  return { from: formatDate(monday), to: formatDate(sunday) };
}

function getThisMonth(): { from: string; to: string } {
  const now = new Date();
  const start = new Date(now.getFullYear(), now.getMonth(), 1);
  const end = new Date(now.getFullYear(), now.getMonth() + 1, 0);
  return { from: formatDate(start), to: formatDate(end) };
}

@Component({
  standalone: true,
  imports: [CommonModule, ReactiveFormsModule, RouterLink],
  selector: 'app-calls',
  templateUrl: './calls.html',
  styleUrl: './calls.css',
})
export class Calls {
  private api = inject(CallsApiService);
  private router = inject(Router);
  private route = inject(ActivatedRoute);
  private destroyRef = inject(DestroyRef);

  fromCtrl = new FormControl('', { nonNullable: true });
  toCtrl = new FormControl('', { nonNullable: true });
  activeRange: QuickRange = null;

  private qp$ = this.route.queryParamMap.pipe(
    map((p) => ({
      page: asInt(p.get('page'), 1),
      limit: asInt(p.get('limit'), 10),
      from: (p.get('from') ?? '').trim(),
      to: (p.get('to') ?? '').trim(),
    })),
    shareReplay({ bufferSize: 1, refCount: true })
  );

  constructor() {
    this.qp$.pipe(takeUntilDestroyed(this.destroyRef)).subscribe(({ from, to }) => {
      if (this.fromCtrl.value !== from) this.fromCtrl.setValue(from, { emitEvent: false });
      if (this.toCtrl.value !== to) this.toCtrl.setValue(to, { emitEvent: false });
    });

    this.fromCtrl.valueChanges
      .pipe(
        startWith(this.fromCtrl.value),
        map((v) => v.trim()),
        debounceTime(300),
        distinctUntilChanged(),
        takeUntilDestroyed(this.destroyRef)
      )
      .subscribe((from) => {
        this.activeRange = null;
        this.setQuery({ from, page: 1 });
      });

    this.toCtrl.valueChanges
      .pipe(
        startWith(this.toCtrl.value),
        map((v) => v.trim()),
        debounceTime(300),
        distinctUntilChanged(),
        takeUntilDestroyed(this.destroyRef)
      )
      .subscribe((to) => {
        this.activeRange = null;
        this.setQuery({ to, page: 1 });
      });
  }

  res$ = this.qp$.pipe(
    switchMap(({ page, limit, from, to }) =>
      this.api.getCalls({ page, limit, status: 'all', from: from || undefined, to: to || undefined })
    ),
    catchError(() => of(null)),
    shareReplay({ bufferSize: 1, refCount: true })
  );

  setQuickRange(range: QuickRange) {
    this.activeRange = range;
    let dates: { from: string; to: string };
    switch (range) {
      case 'today':
        dates = getToday();
        break;
      case 'week':
        dates = getThisWeek();
        break;
      case 'month':
        dates = getThisMonth();
        break;
      default:
        dates = { from: '', to: '' };
    }
    this.fromCtrl.setValue(dates.from, { emitEvent: false });
    this.toCtrl.setValue(dates.to, { emitEvent: false });
    this.setQuery({ from: dates.from, to: dates.to, page: 1 });
  }

  setPage(page: number) {
    if (page < 1) return;
    this.setQuery({ page });
  }

  pageButtons(page: number, total: number): PageBtn[] {
    if (total <= 1) return [];

    const out: PageBtn[] = [];
    const clamp = (v: number) => Math.max(1, Math.min(total, v));

    const core = new Set<number>([1, 2, total - 1, total, clamp(page - 1), page, clamp(page + 1)]);

    const pages = Array.from(core)
      .filter((n) => n >= 1 && n <= total)
      .sort((a, b) => a - b);

    let prev = 0;
    for (const p of pages) {
      if (prev && p - prev > 1) out.push({ type: 'dots', key: `d${prev}_${p}` });
      out.push({ type: 'page', key: `p${p}`, value: p });
      prev = p;
    }

    return out;
  }

  private setQuery(partial: Partial<{ page: number; limit: number; from: string; to: string }>) {
    const cur = this.route.snapshot.queryParamMap;

    const merged = {
      page: asInt(cur.get('page'), 1),
      limit: asInt(cur.get('limit'), 10),
      from: (cur.get('from') ?? '').trim(),
      to: (cur.get('to') ?? '').trim(),
      ...partial,
    };

    this.router.navigate([], {
      relativeTo: this.route,
      queryParams: merged,
      queryParamsHandling: '',
    });
  }
}

