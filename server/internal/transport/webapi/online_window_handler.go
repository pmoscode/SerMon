package webapi

import (
	"context"
	"errors"
	"time"

	"connectrpc.com/connect"

	"github.com/pmoscode/SerMon/server/internal/app/access"
	"github.com/pmoscode/SerMon/server/internal/domain/identity"
	"github.com/pmoscode/SerMon/server/internal/domain/schedule"
	webv1 "github.com/pmoscode/SerMon/server/internal/gen/sermon/web/v1"
)

// NodeWindowSetter sets the online windows of nodes (fleet.WindowSetter, V1.1-02).
type NodeWindowSetter interface {
	SetOnlineWindows(ctx context.Context, c access.Caller, node identity.NodeID, windows schedule.Windows) error
}

// WithWindowSetter enables SetNodeOnlineWindows.
func (h *NodeHandler) WithWindowSetter(s NodeWindowSetter) *NodeHandler {
	h.windows = s
	return h
}

// SetNodeOnlineWindows replaces the online windows of a node (ADR 0048).
func (h *NodeHandler) SetNodeOnlineWindows(ctx context.Context, req *connect.Request[webv1.SetNodeOnlineWindowsRequest]) (*connect.Response[webv1.SetNodeOnlineWindowsResponse], error) {
	if h.windows == nil {
		return nil, connect.NewError(connect.CodeUnimplemented, errors.New("online windows are not configured"))
	}
	c, err := callerFrom(ctx)
	if err != nil {
		return nil, err
	}
	id, err := parseID(req.Msg.GetNodeId())
	if err != nil {
		return nil, err
	}
	windows := make(schedule.Windows, 0, len(req.Msg.GetWindows()))
	for _, w := range req.Msg.GetWindows() {
		windows = append(windows, scheduleOf(w))
	}
	if err := h.windows.SetOnlineWindows(ctx, c, identity.NodeID(id), windows); err != nil {
		if errors.Is(err, schedule.ErrInvalidWindow) {
			return nil, connect.NewError(connect.CodeInvalidArgument, err)
		}
		return nil, h.identityFailure(ctx, "set node online windows", err)
	}
	return connect.NewResponse(&webv1.SetNodeOnlineWindowsResponse{}), nil
}

func scheduleOf(w *webv1.OnlineWindow) schedule.Schedule {
	s := schedule.Schedule{
		Start:    time.Duration(w.GetStartMinute()) * time.Minute,
		Duration: time.Duration(w.GetDurationMinutes()) * time.Minute, TimeZone: w.GetTimeZone(),
	}
	for _, d := range w.GetDays() {
		s.Days = append(s.Days, weekday(d))
	}
	return s
}

func onlineWindowsView(windows schedule.Windows) []*webv1.OnlineWindow {
	out := make([]*webv1.OnlineWindow, 0, len(windows))
	for _, w := range windows {
		v := &webv1.OnlineWindow{
			StartMinute: int32(w.Start / time.Minute), DurationMinutes: int32(w.Duration / time.Minute), TimeZone: w.TimeZone, //nolint:gosec // G115: minutes of a day
		}
		for _, d := range w.Days {
			v.Days = append(v.Days, apiWeekday(d))
		}
		out = append(out, v)
	}
	return out
}
