const int kTdraStartHourGst = 9; // 09:00 GST inclusive
const int kTdraEndHourGst = 18; // 18:00 GST exclusive

class TdraWindowStatus {
  const TdraWindowStatus({
    required this.isWithinCallingHours,
    required this.gstHour,
    required this.gstMinute,
    required this.formattedGstClock,
  });

  final bool isWithinCallingHours;
  final int gstHour;
  final int gstMinute;
  final String formattedGstClock;
}

/// Computes current Gulf Standard Time (UTC+4, Asia/Dubai) and checks
/// UAE TDRA calling hours (09:00-18:00 GST).
TdraWindowStatus evaluateTdraCallingWindow([DateTime? now]) {
  final gst = (now ?? DateTime.now()).toUtc().add(const Duration(hours: 4));
  final hh = gst.hour.toString().padLeft(2, '0');
  final mm = gst.minute.toString().padLeft(2, '0');
  final withinHours =
      gst.hour >= kTdraStartHourGst && gst.hour < kTdraEndHourGst;

  return TdraWindowStatus(
    isWithinCallingHours: withinHours,
    gstHour: gst.hour,
    gstMinute: gst.minute,
    formattedGstClock: '$hh:$mm GST',
  );
}
