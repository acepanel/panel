package types

import "context"

type TaskRunner interface {
	Run(ctx context.Context)
	Wait(ctx context.Context)
	Notify()
	Cancel(id uint) bool
}
