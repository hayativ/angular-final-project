import { CommonModule } from '@angular/common';
import { Component, inject } from '@angular/core';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { BehaviorSubject, catchError, map, of, shareReplay, switchMap, tap } from 'rxjs';
import { CallsApiService } from '../../api/calls-api.service';
import { Call } from '../../models/call.model';
import { CallTranscript } from '../../models/transcript.model';

@Component({
  standalone: true,
  imports: [CommonModule, RouterLink],
  selector: 'app-call-details',
  templateUrl: './call-details.html',
  styleUrl: './call-details.css',
})
export class CallDetails {
  private route = inject(ActivatedRoute);
  private api = inject(CallsApiService);

  id$ = this.route.paramMap.pipe(map((p) => p.get('id') || ''));

  private refresh$ = new BehaviorSubject<void>(undefined);

  call$ = this.id$.pipe(
    switchMap((id) => this.refresh$.pipe(map(() => id))),
    switchMap((id) => this.api.getCallById(id).pipe(catchError(() => of(null)))),
    shareReplay({ bufferSize: 1, refCount: true })
  );

  transcript$ = this.id$.pipe(
    switchMap((id) => this.api.getTranscript(id).pipe(catchError(() => of(null)))),
    shareReplay({ bufferSize: 1, refCount: true })
  );

  loading = false;
  actionError: string | null = null;

  startCall(call: Call) {
    this.loading = true;
    this.actionError = null;
    this.api.startCall(call.id).subscribe({
      next: () => {
        this.loading = false;
        this.refresh$.next();
      },
      error: (err) => {
        this.loading = false;
        this.actionError = err?.error?.message || 'Failed to start call';
      }
    });
  }

  finishCall(call: Call) {
    this.loading = true;
    this.actionError = null;
    this.api.finishCall(call.id).subscribe({
      next: () => {
        this.loading = false;
        this.refresh$.next();
      },
      error: (err) => {
        this.loading = false;
        this.actionError = err?.error?.message || 'Failed to finish call';
      }
    });
  }

  formatTime(seconds: number): string {
    const mins = Math.floor(seconds / 60);
    const secs = seconds % 60;
    return `${mins}:${secs.toString().padStart(2, '0')}`;
  }
}

