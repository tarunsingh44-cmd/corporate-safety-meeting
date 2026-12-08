using System.Globalization;
using System.Text;
namespace CorporateSafetyMeeting.API.Common;

public static class ReportCsv
{
    public static byte[] Write(IEnumerable<object?[]> rows)
    {
        var csv = new StringBuilder("\uFEFF");
        foreach (var row in rows) csv.AppendJoin(',', row.Select(Cell)).Append("\r\n");
        return Encoding.UTF8.GetBytes(csv.ToString());
    }
    private static string Cell(object? value)
    {
        var text = Convert.ToString(value, CultureInfo.InvariantCulture) ?? "";
        if (value is string && text.Length > 0)
        {
            var first = 0;
            while (first < text.Length && (char.IsWhiteSpace(text[first]) || char.IsControl(text[first]) || char.GetUnicodeCategory(text[first]) == UnicodeCategory.Format)) first++;
            if (char.IsControl(text[0]) || first < text.Length && "=+-@\uFF1D\uFF0B\uFF0D\uFF20".Contains(text[first])) text = "'" + text;
        }
        return "\"" + text.Replace("\"", "\"\"") + "\"";
    }
}
